#!/usr/bin/env python3
"""Prune old objects from the public Nix cache without breaking pins.

An object is deleted only when it is older than the retention window and is
neither pinned by a flake.lock on the default branch of a repository in our
organization, nor referenced (transitively) by anything kept. When the pins
or the reference graph cannot be read, nothing is deleted and the run fails.
"""

from __future__ import annotations

import atexit
import base64
import concurrent.futures
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

GITHUB_API = "https://api.github.com"
PIN_CACHE_KEY = "_nix-cache-prune/pins.json"
PIN_CACHE_VERSION = 2
PIN_EVAL_VERSION = 1
STORE_PATH_RE = re.compile(r"^/nix/store/[0-9a-z]{32}-[^/]+$")
STORE_HASH_RE = re.compile(r"^[0-9a-z]{32}$")
GIT_URL_RE = re.compile(r"^(?:ssh://git@|https?://(?:[^/@]+@)?|git@)github\.com[:/]([^/]+)/(.+?)(?:\.git)?/?$")
GITHUB_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+$")
GITHUB_REV_RE = re.compile(r"^[0-9a-f]{40}$")

PRIVATE_PATTERNS: list[re.Pattern[str]] = []


class PruneError(RuntimeError):
    pass


class HttpError(PruneError):
    def __init__(self, status: int, description: str) -> None:
        super().__init__(f"{description} failed with HTTP {status}")
        self.status = status


def env_value(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise PruneError(f"{name} is not set")
    return value


def scrub(text: str) -> str:
    if TOKEN:
        text = text.replace(TOKEN, "[redacted]")
    for pattern in PRIVATE_PATTERNS:
        text = pattern.sub("[private-repository]", text)
    return text


def set_private_repositories(repos: list[dict]) -> None:
    names: set[str] = set()
    for repo in repos:
        if repo["visibility"] != "public":
            names.add(repo["full_name"])
            names.add(repo["name"])
    if not names:
        return
    ordered = sorted(names, key=len, reverse=True)
    PRIVATE_PATTERNS.append(
        re.compile(r"(?<![A-Za-z0-9_.-])(?:" + "|".join(re.escape(name) for name in ordered) + r")(?![A-Za-z0-9_.-])")
    )


def human_bytes(count: int) -> str:
    value = float(count)
    for unit in ("bytes", "KiB", "MiB", "GiB", "TiB"):
        if value < 1024 or unit == "TiB":
            if unit == "bytes":
                return f"{int(value)} bytes"
            return f"{value:.2f} {unit}"
        value /= 1024
    return f"{count} bytes"


def http_get_bytes(url: str, headers: dict[str, str], description: str, timeout: int = 60, retries: int = 5) -> bytes:
    last_error: Exception | None = None
    for attempt in range(retries):
        try:
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            status = error.code
            if status == 404:
                raise HttpError(status, description) from None
            if status in (429, 500, 502, 503, 504) and attempt < retries - 1:
                retry_after = error.headers.get("Retry-After") if error.headers else None
                delay = float(retry_after) if retry_after and retry_after.isdigit() else min(2**attempt, 15)
                time.sleep(delay)
                continue
            raise HttpError(status, description) from None
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as error:
            last_error = error
            if attempt < retries - 1:
                time.sleep(min(2**attempt, 15))
                continue
    raise PruneError(f"{description} failed: {scrub(str(last_error))[:200]}")


def github_get_json(path: str, description: str) -> object:
    headers = {
        "Authorization": f"Bearer {TOKEN}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nix-cache-prune",
    }
    raw = http_get_bytes(GITHUB_API + path, headers, description)
    try:
        return json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise PruneError(f"{description} returned invalid JSON") from None


def run_aws(*args: str, timeout: int = 600) -> str:
    command = ["aws", "--endpoint-url", ENDPOINT, *args]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise PruneError("the object store request timed out") from None
    if result.returncode != 0:
        detail = result.stderr.strip().splitlines()
        tail = scrub(detail[-1])[:200] if detail else f"exit {result.returncode}"
        raise PruneError(f"the object store request failed: {tail}")
    return result.stdout


def list_bucket_objects() -> dict[str, dict]:
    objects: dict[str, dict] = {}
    token: str | None = None
    while True:
        args = ["s3api", "list-objects-v2", "--bucket", BUCKET, "--output", "json"]
        if token:
            args += ["--continuation-token", token]
        output = run_aws(*args)
        data = json.loads(output) if output.strip() else {}
        for entry in data.get("Contents", []):
            key = entry.get("Key")
            modified_raw = entry.get("LastModified")
            if not isinstance(key, str) or not isinstance(modified_raw, str):
                raise PruneError("the object listing contained an entry without a key or timestamp")
            try:
                modified = datetime.datetime.fromisoformat(modified_raw.replace("Z", "+00:00"))
            except ValueError:
                raise PruneError("the object listing contained an unreadable timestamp") from None
            if modified.tzinfo is None:
                modified = modified.replace(tzinfo=datetime.timezone.utc)
            size = int(entry.get("Size", 0))
            if key in objects:
                raise PruneError("the object listing returned a duplicate key")
            objects[key] = {"last_modified": modified, "size": size}
        if data.get("IsTruncated"):
            token = data.get("NextContinuationToken")
            if not isinstance(token, str) or not token:
                raise PruneError("the object listing was truncated without a continuation token")
        else:
            return objects


def make_git_env() -> dict[str, str]:
    global GIT_CONFIG_PATH
    handle, path = tempfile.mkstemp(prefix="nix-cache-prune-gitconfig-")
    os.close(handle)
    os.chmod(path, 0o600)
    auth = base64.b64encode(f"x-access-token:{TOKEN}".encode()).decode()
    with open(path, "w", encoding="utf-8") as handle_file:
        handle_file.write(
            '[url "https://github.com/"]\n'
            "\tinsteadOf = ssh://git@github.com/\n"
            '[url "https://github.com/"]\n'
            "\tinsteadOf = git@github.com:\n"
            '[http "https://github.com/"]\n'
            f"\textraheader = AUTHORIZATION: basic {auth}\n"
        )
    GIT_CONFIG_PATH = path
    atexit.register(lambda: os.path.exists(path) and os.unlink(path))
    return {"GIT_CONFIG_GLOBAL": path, "GIT_TERMINAL_PROMPT": "0"}


def run_git(args: list[str], timeout: int = 300) -> str:
    env = os.environ.copy()
    env.update(GIT_ENV)
    try:
        result = subprocess.run(["git", *args], capture_output=True, text=True, timeout=timeout, env=env)
    except subprocess.TimeoutExpired:
        raise PruneError("reading a repository tree with git timed out") from None
    if result.returncode != 0:
        detail = result.stderr.strip().splitlines()
        tail = scrub(detail[-1])[:200] if detail else f"exit {result.returncode}"
        raise PruneError(f"reading a repository tree with git failed: {tail}")
    return result.stdout


def list_org_repos() -> list[dict]:
    repos: list[dict] = []
    page = 1
    while True:
        data = github_get_json(
            f"/orgs/{urllib.parse.quote(ORG, safe='')}/repos?per_page=100&page={page}&type=all",
            "listing organization repositories",
        )
        if not isinstance(data, list):
            raise PruneError("listing organization repositories returned an unexpected shape")
        if not data:
            break
        for entry in data:
            if not isinstance(entry, dict):
                raise PruneError("listing organization repositories returned an unexpected entry")
            name = entry.get("name")
            full_name = entry.get("full_name")
            branch = entry.get("default_branch")
            visibility = entry.get("visibility")
            if not (isinstance(name, str) and isinstance(full_name, str) and isinstance(branch, str) and branch):
                raise PruneError("listing organization repositories returned a repository without a name or default branch")
            if not full_name.startswith(f"{ORG}/"):
                raise PruneError("listing organization repositories returned a repository outside the organization")
            repos.append(
                {
                    "name": name,
                    "full_name": full_name,
                    "default_branch": branch,
                    "visibility": visibility if isinstance(visibility, str) else "private",
                }
            )
        if len(data) < 100:
            break
        page += 1
        if page > 100:
            raise PruneError("listing organization repositories did not finish")
    if not repos:
        raise PruneError("no repositories were readable from the organization")
    return repos


def lockfiles_from_partial_clone(repo: dict) -> list[str]:
    temporary = tempfile.mkdtemp(prefix="nix-cache-prune-clone-")
    try:
        clone = os.path.join(temporary, "repo")
        run_git(
            [
                "clone",
                "--depth",
                "1",
                "--filter=blob:none",
                "--no-checkout",
                "--quiet",
                "--branch",
                repo["default_branch"],
                f"https://github.com/{repo['full_name']}.git",
                clone,
            ]
        )
        output = run_git(["git", "-C", clone, "ls-tree", "-r", "--name-only", "HEAD"])
        paths = [line for line in output.splitlines() if line.rsplit("/", 1)[-1] == "flake.lock"]
        return sorted(paths)
    finally:
        shutil.rmtree(temporary, ignore_errors=True)


def repo_lockfiles(repo: dict) -> list[str]:
    owner_repo = urllib.parse.quote(repo["full_name"], safe="/")
    branch = urllib.parse.quote(repo["default_branch"], safe="")
    try:
        tree = github_get_json(
            f"/repos/{owner_repo}/git/trees/{branch}?recursive=1",
            "reading a repository tree from the default branch",
        )
    except HttpError as error:
        if error.status == 409:
            return []
        raise
    if not isinstance(tree, dict) or not isinstance(tree.get("tree"), list):
        raise PruneError("reading a repository tree returned an unexpected shape")
    if tree.get("truncated"):
        return lockfiles_from_partial_clone(repo)
    paths = []
    for entry in tree["tree"]:
        if not isinstance(entry, dict):
            continue
        path = entry.get("path")
        if entry.get("type") == "blob" and isinstance(path, str) and path.rsplit("/", 1)[-1] == "flake.lock":
            paths.append(path)
    return sorted(paths)


def pin_from_locked(locked: dict) -> tuple[str, str] | None:
    kind = locked.get("type")
    repo_name: str | None = None
    if kind == "github":
        owner = locked.get("owner")
        if isinstance(owner, str) and owner.lower() == ORG.lower():
            candidate = locked.get("repo")
            if isinstance(candidate, str):
                repo_name = candidate
    elif kind == "git":
        url = locked.get("url")
        if isinstance(url, str):
            match = GIT_URL_RE.match(url)
            if match and match.group(1).lower() == ORG.lower():
                repo_name = match.group(2)
    if repo_name is None:
        return None
    rev = locked.get("rev")
    if not GITHUB_REPO_RE.match(repo_name) or not isinstance(rev, str) or not GITHUB_REV_RE.match(rev):
        raise PruneError("a flake.lock pins an invalid revision for an organization repository")
    return repo_name, rev


def read_flake_lock(repo: dict, path: str) -> object:
    owner_repo = urllib.parse.quote(repo["full_name"], safe="/")
    encoded_path = urllib.parse.quote(path, safe="/")
    branch = urllib.parse.quote(repo["default_branch"], safe="")
    data = github_get_json(
        f"/repos/{owner_repo}/contents/{encoded_path}?ref={branch}",
        "reading a flake.lock from the default branch",
    )
    if not isinstance(data, dict) or data.get("type") != "file" or not isinstance(data.get("content"), str):
        raise PruneError("a flake.lock could not be read from the default branch")
    try:
        raw = base64.b64decode(data["content"])
        parsed = json.loads(raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError):
        raise PruneError("a flake.lock is not valid JSON") from None
    if not isinstance(parsed, dict) or not isinstance(parsed.get("nodes"), dict):
        raise PruneError("a flake.lock has no nodes")
    return parsed


def discover_pins(repos: list[dict]) -> tuple[set[tuple[str, str]], int, int]:
    lockfiles: list[tuple[dict, str]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=HTTP_JOBS) as pool:
        futures = {pool.submit(repo_lockfiles, repo): repo for repo in repos}
        for future in concurrent.futures.as_completed(futures):
            paths = future.result()
            repo = futures[future]
            for path in paths:
                lockfiles.append((repo, path))

    def read_task(task: tuple[dict, str]) -> set[tuple[str, str]]:
        repo, path = task
        lock = read_flake_lock(repo, path)
        found: set[tuple[str, str]] = set()
        for node in lock["nodes"].values():
            if not isinstance(node, dict) or node.get("flake") is False:
                continue
            locked = node.get("locked")
            if not isinstance(locked, dict):
                continue
            pin = pin_from_locked(locked)
            if pin is not None:
                found.add(pin)
        return found

    pins: set[tuple[str, str]] = set()
    with concurrent.futures.ThreadPoolExecutor(max_workers=HTTP_JOBS) as pool:
        futures = [pool.submit(read_task, task) for task in lockfiles]
        for future in concurrent.futures.as_completed(futures):
            pins.update(future.result())
    if not lockfiles:
        raise PruneError("no flake.lock was readable from the organization's default branches")
    return pins, len(repos), len(lockfiles)


def pin_cache_key(repo_name: str, rev: str) -> str:
    material = f"v{PIN_EVAL_VERSION}|{ORG}/{repo_name}@{rev}|{','.join(SYSTEMS)}"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def load_pin_cache(objects: dict[str, dict]) -> dict[str, list[str]]:
    if PIN_CACHE_KEY not in objects:
        return {}
    handle, path = tempfile.mkstemp(prefix="nix-cache-prune-pins-", suffix=".json")
    os.close(handle)
    try:
        run_aws("s3api", "get-object", "--bucket", BUCKET, "--key", PIN_CACHE_KEY, path, "--output", "json")
        with open(path, encoding="utf-8") as handle_file:
            payload = json.load(handle_file)
    except (PruneError, OSError, json.JSONDecodeError):
        return {}
    finally:
        if os.path.exists(path):
            os.unlink(path)
    entries = payload.get("pins") if isinstance(payload, dict) else None
    if not isinstance(entries, dict):
        return {}
    result: dict[str, list[str]] = {}
    for key, store_hashes in entries.items():
        if (
            isinstance(key, str)
            and isinstance(store_hashes, list)
            and all(isinstance(item, str) and STORE_HASH_RE.match(item) for item in store_hashes)
        ):
            result[key] = store_hashes
    return result


def save_pin_cache(pins: dict[str, list[str]]) -> None:
    payload = {"version": PIN_CACHE_VERSION, "systems": SYSTEMS, "pins": pins}
    handle, path = tempfile.mkstemp(prefix="nix-cache-prune-pins-", suffix=".json")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as handle_file:
            json.dump(payload, handle_file, separators=(",", ":"), sort_keys=True)
        run_aws(
            "s3api",
            "put-object",
            "--bucket",
            BUCKET,
            "--key",
            PIN_CACHE_KEY,
            "--body",
            path,
            "--content-type",
            "application/json",
            "--output",
            "json",
        )
    except (PruneError, OSError) as error:
        print(f"warning: the pin cache could not be written ({scrub(str(error))[:200]})", flush=True)
    finally:
        if os.path.exists(path):
            os.unlink(path)


NIX_EXPRESSION = """
let
  flake = (builtins.getFlake %s).outputs;
  systems = %s;
  try = e: let r = builtins.tryEval e; in if r.success then r.value else null;
  one = pkgs: n:
    let v = try pkgs.${n}; in
    if builtins.isAttrs v && v ? outPath then try v.outPath else null;
  pathsFor = system:
    let
      pkgs = try (flake.packages.${system} or {});
      names = if builtins.isAttrs pkgs then builtins.attrNames pkgs else [];
      pkgPaths = builtins.filter (x: x != null && builtins.isString x) (map (one pkgs) names);
      shell = try (flake.devShells.${system}.default.inputDerivation.outPath or null);
      shellPaths = if builtins.isString shell then [ shell ] else [];
    in pkgPaths ++ shellPaths;
in builtins.listToAttrs (map (s: { name = s; value = pathsFor s; }) systems)
"""


def evaluate_pin(repo_name: str, rev: str) -> list[str]:
    reference = f"github:{ORG}/{repo_name}/{rev}"
    systems_nix = "[ " + " ".join(json.dumps(system) for system in SYSTEMS) + " ]"
    expression = NIX_EXPRESSION % (json.dumps(reference), systems_nix)
    command = [
        "nix",
        "--extra-experimental-features",
        "nix-command flakes",
        "eval",
        "--impure",
        "--json",
        "--no-update-lock-file",
        "--expr",
        expression,
    ]
    env = os.environ.copy()
    env.update(GIT_ENV)
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=EVAL_TIMEOUT, env=env)
    except subprocess.TimeoutExpired:
        raise PruneError("evaluating a pinned flake timed out") from None
    if result.returncode != 0:
        lines = [line for line in result.stderr.splitlines() if line.strip()]
        tail = scrub(lines[-1])[:240] if lines else f"exit {result.returncode}"
        raise PruneError(f"evaluating a pinned flake failed: {tail}")
    try:
        evaluated = json.loads(result.stdout)
    except json.JSONDecodeError:
        raise PruneError("evaluating a pinned flake did not return JSON") from None
    if not isinstance(evaluated, dict):
        raise PruneError("evaluating a pinned flake returned an unexpected shape")
    store_hashes: set[str] = set()
    for system in SYSTEMS:
        values = evaluated.get(system)
        if values is None:
            continue
        if not isinstance(values, list):
            raise PruneError("evaluating a pinned flake returned an unexpected path list")
        for value in values:
            if not isinstance(value, str) or not STORE_PATH_RE.match(value):
                raise PruneError("evaluating a pinned flake returned an unexpected store path")
            basename = value.rsplit("/", 1)[-1]
            store_hash = basename.split("-", 1)[0]
            if not STORE_HASH_RE.match(store_hash):
                raise PruneError("evaluating a pinned flake returned an unexpected store path")
            store_hashes.add(store_hash)
    return sorted(store_hashes)


def resolve_pin_paths(
    pins: set[tuple[str, str]],
    repos_by_name: dict[str, dict],
    objects: dict[str, dict],
) -> tuple[dict[str, list[str]], int, int]:
    cache = load_pin_cache(objects)
    results: dict[str, list[str]] = {}
    pending: list[tuple[str, str, str]] = []
    skipped = 0
    for repo_name, rev in sorted(pins):
        if repo_name.lower() not in repos_by_name:
            skipped += 1
            continue
        key = pin_cache_key(repo_name, rev)
        if key in cache:
            results[key] = cache[key]
        else:
            pending.append((repo_name, rev, key))
    if pending:
        executor = concurrent.futures.ThreadPoolExecutor(max_workers=EVAL_JOBS)
        try:
            futures = {
                executor.submit(evaluate_pin, repo_name, rev): (repo_name, rev, key)
                for repo_name, rev, key in pending
            }
            for future in concurrent.futures.as_completed(futures):
                key = futures[future][2]
                results[key] = future.result()
        except BaseException:
            for future in futures:
                future.cancel()
            executor.shutdown(wait=True, cancel_futures=True)
            raise
        else:
            executor.shutdown(wait=True)
    current = {pin_cache_key(repo_name, rev): results[pin_cache_key(repo_name, rev)] for repo_name, rev in pins if pin_cache_key(repo_name, rev) in results}
    return current, len(pins), skipped


def fetch_narinfo(store_hash: str) -> dict:
    url = f"{CACHE_URL}/{store_hash}.narinfo"
    headers = {"User-Agent": "nix-cache-prune"}
    raw = http_get_bytes(url, headers, "reading a cache narinfo")
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise PruneError("a cache narinfo is not valid UTF-8") from None
    fields: dict[str, str] = {}
    for line in text.splitlines():
        if ": " in line:
            key, value = line.split(": ", 1)
            fields[key] = value.strip()
    nar_url = fields.get("URL")
    if not nar_url:
        raise PruneError("a cache narinfo has no URL")
    references = fields.get("References", "").split()
    store_path = fields.get("StorePath", f"/nix/store/{store_hash}")
    return {"url": nar_url, "references": references, "store_path": store_path}


def compute_keep_graph(
    objects: dict[str, dict],
    cutoff: datetime.datetime,
    pinned_hashes: set[str],
) -> tuple[dict[str, dict], dict[str, str], dict[str, str], dict[str, set[str]]]:
    narinfo_objects: dict[str, dict] = {}
    nar_objects: dict[str, dict] = {}
    for key, entry in objects.items():
        if key.endswith(".narinfo"):
            narinfo_objects[key[: -len(".narinfo")]] = entry
        elif key.startswith("nar/"):
            nar_objects[key] = entry

    seeds: dict[str, set[str]] = {}
    for store_hash, entry in narinfo_objects.items():
        reasons: set[str] = set()
        if entry["last_modified"] >= cutoff:
            reasons.add("younger than the window")
        if store_hash in pinned_hashes:
            reasons.add("pinned by a flake.lock")
        if reasons:
            seeds[store_hash] = reasons

    keep_info: dict[str, dict] = {}
    keep_nar: dict[str, str] = {}
    parents: dict[str, str] = {}
    scheduled = set(seeds)
    frontier = sorted(seeds)
    with concurrent.futures.ThreadPoolExecutor(max_workers=NARINFO_JOBS) as pool:
        while frontier:
            batch = frontier
            frontier = []
            results = list(pool.map(fetch_narinfo, batch))
            for store_hash, info in zip(batch, results):
                reasons = keep_info.setdefault(store_hash, {"reasons": set(), "store_path": info["store_path"]})
                reasons["reasons"].update(seeds.get(store_hash, set()))
                reasons["store_path"] = info["store_path"]
                keep_nar.setdefault(info["url"], info["store_path"])
                for reference in info["references"]:
                    if "-" not in reference:
                        raise PruneError("a cache narinfo has a malformed reference")
                    ref_hash = reference.split("-", 1)[0]
                    if f"{ref_hash}.narinfo" not in objects or ref_hash in scheduled:
                        continue
                    scheduled.add(ref_hash)
                    parents[ref_hash] = info["store_path"]
                    frontier.append(ref_hash)
    for store_hash in keep_info:
        if store_hash in pinned_hashes:
            keep_info[store_hash]["reasons"].add("pinned by a flake.lock")
    for store_hash, parent in parents.items():
        if store_hash in keep_info:
            keep_info[store_hash]["reasons"].add(f"referenced by {parent}")
    return keep_info, keep_nar


def delete_objects(keys: list[str]) -> tuple[int, list[str]]:
    deleted = 0
    errors: list[str] = []
    for start in range(0, len(keys), 1000):
        batch = keys[start : start + 1000]
        handle, payload_path = tempfile.mkstemp(prefix="nix-cache-prune-delete-", suffix=".json")
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as payload:
                json.dump({"Objects": [{"Key": key} for key in batch], "Quiet": True}, payload)
            try:
                output = run_aws(
                    "s3api",
                    "delete-objects",
                    "--bucket",
                    BUCKET,
                    "--delete",
                    f"file://{payload_path}",
                    "--output",
                    "json",
                )
            except PruneError as error:
                errors.append(scrub(str(error)))
                break
        finally:
            if os.path.exists(payload_path):
                os.unlink(payload_path)
        data = json.loads(output) if output.strip() else {}
        failed = data.get("Errors") or []
        if failed:
            errors.extend(f"{entry.get('Key')}: {entry.get('Code')} {entry.get('Message')}" for entry in failed)
        deleted += len(batch) - len(failed)
    return deleted, errors


def append_report(lines: list[str]) -> None:
    text = "\n".join(lines)
    print(text, flush=True)
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as handle:
            handle.write(text + "\n")


def describe_reasons(reasons: set[str]) -> str:
    ordered = sorted(reason for reason in reasons if reason)
    return "; ".join(ordered) if ordered else "kept"


def main() -> int:
    global TOKEN, ORG, BUCKET, ENDPOINT, CACHE_URL, RETAIN_DAYS, DRY_RUN
    global SYSTEMS, EVAL_JOBS, EVAL_TIMEOUT, HTTP_JOBS, NARINFO_JOBS, GIT_ENV

    TOKEN = env_value("NIX_CACHE_PRUNE_TOKEN")
    ORG = os.environ.get("NIX_CACHE_ORG", "systemfsoftware").strip() or "systemfsoftware"
    BUCKET = env_value("NIX_CACHE_BUCKET")
    ENDPOINT = env_value("NIX_CACHE_R2_ENDPOINT")
    CACHE_URL = os.environ.get("NIX_CACHE_URL", "https://nix.systemfsoftware.com").rstrip("/")
    RETAIN_DAYS = int(env_value("RETAIN_DAYS"))
    if RETAIN_DAYS < 1:
        raise PruneError("the retention window must be at least one day")
    DRY_RUN = os.environ.get("DRY_RUN", "false").strip().lower() in ("1", "true", "yes")
    SYSTEMS = [item.strip() for item in os.environ.get("NIX_CACHE_SYSTEMS", "x86_64-linux,aarch64-linux").split(",") if item.strip()]
    if not SYSTEMS:
        raise PruneError("no Nix systems were configured")
    EVAL_JOBS = max(1, int(os.environ.get("NIX_CACHE_EVAL_JOBS", "6")))
    EVAL_TIMEOUT = max(60, int(os.environ.get("NIX_CACHE_EVAL_TIMEOUT", "600")))
    HTTP_JOBS = max(1, int(os.environ.get("NIX_CACHE_HTTP_JOBS", "12")))
    NARINFO_JOBS = max(1, int(os.environ.get("NIX_CACHE_NARINFO_JOBS", "32")))
    GIT_ENV = make_git_env()

    now = datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=RETAIN_DAYS)

    objects = list_bucket_objects()
    total_objects = len(objects)
    total_bytes = sum(entry["size"] for entry in objects.values())

    repos = list_org_repos()
    set_private_repositories(repos)
    repos_by_name = {repo["name"].lower(): repo for repo in repos}
    pins, repo_count, lockfile_count = discover_pins(repos)
    pin_paths_by_key, pin_count, skipped_pins = resolve_pin_paths(pins, repos_by_name, objects)
    if not DRY_RUN:
        save_pin_cache(pin_paths_by_key)

    pinned_hashes: set[str] = set()
    for store_hashes in pin_paths_by_key.values():
        pinned_hashes.update(store_hashes)

    narinfo_keys = {key[: -len(".narinfo")]: entry for key, entry in objects.items() if key.endswith(".narinfo")}
    pinned_present = {store_hash for store_hash in pinned_hashes if store_hash in narinfo_keys}
    pinned_missing_hashes = sorted(pinned_hashes - pinned_present)

    keep_info, keep_nar = compute_keep_graph(objects, cutoff, pinned_present)

    delete_narinfo: list[str] = []
    delete_nar: list[str] = []
    for key, entry in sorted(objects.items()):
        if entry["last_modified"] >= cutoff:
            continue
        if key.endswith(".narinfo"):
            store_hash = key[: -len(".narinfo")]
            if store_hash not in keep_info:
                delete_narinfo.append(key)
        elif key.startswith("nar/"):
            if key not in keep_nar:
                delete_nar.append(key)
    delete_keys = sorted(delete_narinfo + delete_nar)
    delete_bytes = sum(objects[key]["size"] for key in delete_keys)

    old_kept_narinfo = sorted(
        store_hash for store_hash, entry in narinfo_keys.items() if store_hash in keep_info and entry["last_modified"] < cutoff
    )
    old_kept_nar = sorted(
        key
        for key, entry in objects.items()
        if key.startswith("nar/") and key in keep_nar and entry["last_modified"] < cutoff
    )
    old_kept_bytes = sum(objects[key]["size"] for key in old_kept_nar) + sum(
        narinfo_keys[store_hash]["size"] for store_hash in old_kept_narinfo
    )
    young_narinfo_count = sum(1 for entry in narinfo_keys.values() if entry["last_modified"] >= cutoff)
    young_nar_count = sum(
        1 for key, entry in objects.items() if key.startswith("nar/") and entry["last_modified"] >= cutoff
    )
    young_bytes = sum(entry["size"] for entry in narinfo_keys.values() if entry["last_modified"] >= cutoff) + sum(
        entry["size"]
        for key, entry in objects.items()
        if key.startswith("nar/") and entry["last_modified"] >= cutoff
    )
    other_keys = [
        key
        for key in objects
        if not key.endswith(".narinfo") and not key.startswith("nar/")
    ]
    other_bytes = sum(objects[key]["size"] for key in other_keys)

    lines: list[str] = []
    lines.append(f"# Nix cache prune — {'dry run' if DRY_RUN else 'run'}")
    lines.append("")
    lines.append(f"- Retention window: {RETAIN_DAYS} days (older than {cutoff.strftime('%Y-%m-%dT%H:%M:%SZ')} is expired)")
    lines.append(f"- Bucket before: {total_objects:,} objects, {human_bytes(total_bytes)} ({total_bytes:,} bytes)")
    lines.append(f"- Repositories scanned on their default branch: {repo_count:,}")
    lines.append(f"- flake.lock files read: {lockfile_count:,}")
    lines.append(f"- Organization-repository inputs pinned: {pin_count:,} unique repository/revision pairs")
    if skipped_pins:
        lines.append(f"- Pinned inputs skipped because their repository is no longer readable in the organization: {skipped_pins:,}")
    lines.append(f"- Pinned store paths: {len(pinned_hashes):,} store paths ({len(pinned_present):,} present, {len(pinned_missing_hashes):,} already absent)")
    lines.append(
        f"- Kept: {young_narinfo_count + young_nar_count + len(old_kept_narinfo) + len(old_kept_nar):,} objects "
        f"({young_narinfo_count + young_nar_count:,} younger than the window, {len(old_kept_narinfo) + len(old_kept_nar):,} older but kept by a pin or reference), "
        f"{human_bytes(young_bytes + old_kept_bytes)}"
    )
    lines.append(f"- Other objects left untouched: {len(other_keys):,} objects, {human_bytes(other_bytes)}")
    lines.append(f"- {'Would delete' if DRY_RUN else 'Deleted'}: {len(delete_keys):,} objects, {human_bytes(delete_bytes)} ({delete_bytes:,} bytes)")
    lines.append("")
    lines.append(f"## {'Would delete' if DRY_RUN else 'Deletion list'} ({len(delete_keys):,} objects, {human_bytes(delete_bytes)})")
    if not delete_keys:
        lines.append("")
        lines.append("Nothing.")
    for key in delete_keys:
        entry = objects[key]
        age_days = (now - entry["last_modified"]).total_seconds() / 86400.0
        lines.append(
            f"- `{key}` — {age_days:.1f}d old, {human_bytes(entry['size'])} — older than the window; not pinned and not referenced by any kept object"
        )
    lines.append("")
    lines.append(f"## Older than the window but kept ({len(old_kept_narinfo) + len(old_kept_nar):,} objects, {human_bytes(old_kept_bytes)})")
    if not old_kept_narinfo and not old_kept_nar:
        lines.append("")
        lines.append("None.")
    for store_hash in old_kept_narinfo:
        entry = narinfo_keys[store_hash]
        age_days = (now - entry["last_modified"]).total_seconds() / 86400.0
        lines.append(f"- `{store_hash}.narinfo` — {age_days:.1f}d old, {human_bytes(entry['size'])} — {describe_reasons(keep_info[store_hash]['reasons'])}")
    for key in old_kept_nar:
        entry = objects[key]
        age_days = (now - entry["last_modified"]).total_seconds() / 86400.0
        lines.append(f"- `{key}` — {age_days:.1f}d old, {human_bytes(entry['size'])} — nar archive for `{keep_nar[key]}`")
    lines.append("")
    lines.append(f"## Younger than the window (kept by age: {young_narinfo_count + young_nar_count:,} objects, {human_bytes(young_bytes)})")
    lines.append("Every object last modified on or after the cutoff is kept; it is not listed individually.")
    if pinned_missing_hashes:
        lines.append("")
        lines.append(f"## Pinned store paths already absent from the cache ({len(pinned_missing_hashes):,}, names omitted)")
        for store_hash in pinned_missing_hashes:
            lines.append(f"- `{store_hash}` — pinned by a flake.lock but the cache answers 404 for its narinfo")
    lines.append("")

    errors: list[str] = []
    deleted = 0
    if not DRY_RUN and delete_keys:
        deleted, errors = delete_objects(delete_keys)
        lines.append(f"Deleted {deleted:,} of {len(delete_keys):,} planned objects.")
        if errors:
            lines.append(f"{len(errors):,} delete(s) failed:")
            for line in errors[:50]:
                lines.append(f"- {scrub(line)}")
    if DRY_RUN:
        lines.append(f"A real run now would remove {len(delete_keys):,} objects ({human_bytes(delete_bytes)}).")
    append_report(lines)
    if errors:
        reason = scrub(f"{len(errors)} delete(s) failed")
        print(f"::error title=nix-cache-prune::{reason}", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except PruneError as error:
        reason = scrub(str(error))
        print(f"::error title=nix-cache-prune::{reason}; nothing was deleted", flush=True)
        summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary_path:
            with open(summary_path, "a", encoding="utf-8") as handle:
                handle.write(f"Nix cache prune failed and deleted nothing: {reason}\n")
        sys.exit(1)
