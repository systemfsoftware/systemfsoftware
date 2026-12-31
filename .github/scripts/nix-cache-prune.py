#!/usr/bin/env python3
"""Prune old objects from the public Nix cache without breaking pinned closures."""

from __future__ import annotations

import concurrent.futures
import datetime
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

GITHUB_API = "https://api.github.com"
PIN_REPO = "systemfsoftware/.github"
PIN_WORKFLOW = "nix-cache-pins.yml"
PIN_ARTIFACT_NAME = "nix-cache-pins"
PIN_ARTIFACT_FILE = "pins.json"
PIN_FORMAT = 1
PIN_MAX_AGE_SECONDS = 2 * 24 * 60 * 60
CLOCK_SKEW_SECONDS = 300
MAX_ARTIFACT_BYTES = 16 * 1024 * 1024
STORE_HASH_RE = re.compile(r"^[0-9a-z]{32}$")
GITHUB_REV_RE = re.compile(r"^[0-9a-f]{40}$")

TOKEN = ""
GITHUB_API_URL = GITHUB_API


class PruneError(RuntimeError):
    pass


class HttpError(PruneError):
    def __init__(self, status: int, description: str) -> None:
        super().__init__(f"{description} failed with HTTP {status}")
        self.status = status


def env_value(name: str, default: str | None = None) -> str:
    value = os.environ.get(name, "").strip()
    if value:
        return value
    if default is not None:
        return default
    raise PruneError(f"{name} is not set")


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
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            if attempt < retries - 1:
                time.sleep(min(2**attempt, 15))
                continue
    raise PruneError(f"{description} failed") from None


def github_get_json(path: str, description: str) -> object:
    headers = {
        "Authorization": f"Bearer {TOKEN}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nix-cache-prune",
    }
    raw = http_get_bytes(GITHUB_API_URL + path, headers, description)
    try:
        return json.loads(raw)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise PruneError(f"{description} returned invalid JSON") from None


class _StripAuthOnOtherHost(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        new_request = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new_request is not None and urllib.parse.urlsplit(newurl).hostname != urllib.parse.urlsplit(req.full_url).hostname:
            for header_map in (new_request.headers, new_request.unredirected_hdrs):
                for name in [key for key in header_map if key.lower() == "authorization"]:
                    del header_map[name]
        return new_request


def download_artifact_zip(repo: str, artifact_id: int) -> bytes:
    url = (
        f"{GITHUB_API_URL}/repos/{urllib.parse.quote(repo, safe='/')}"
        f"/actions/artifacts/{artifact_id}/zip"
    )
    headers = {
        "Authorization": f"Bearer {TOKEN}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nix-cache-prune",
    }
    opener = urllib.request.build_opener(_StripAuthOnOtherHost())
    for attempt in range(5):
        try:
            request = urllib.request.Request(url, headers=headers)
            with opener.open(request, timeout=120) as response:
                data = response.read(MAX_ARTIFACT_BYTES + 1)
            if len(data) > MAX_ARTIFACT_BYTES:
                raise PruneError("pin artifact is malformed")
            return data
        except urllib.error.HTTPError as error:
            status = error.code
            if status in (429, 500, 502, 503, 504) and attempt < 4:
                retry_after = error.headers.get("Retry-After") if error.headers else None
                delay = float(retry_after) if retry_after and retry_after.isdigit() else min(2**attempt, 15)
                time.sleep(delay)
                continue
            raise HttpError(status, "downloading the pin artifact") from None
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            if attempt < 4:
                time.sleep(min(2**attempt, 15))
                continue
            raise PruneError("downloading the pin artifact failed") from None
    raise PruneError("downloading the pin artifact failed")


def parse_utc_datetime(value: object) -> datetime.datetime | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed.astimezone(datetime.timezone.utc)


def parse_pin_zip(data: bytes) -> object:
    if not data:
        raise PruneError("pin artifact is empty")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = [name for name in archive.namelist() if not name.endswith("/")]
            if not names:
                raise PruneError("pin artifact is empty")
            if len(names) != 1 or names[0].rsplit("/", 1)[-1] != PIN_ARTIFACT_FILE:
                raise PruneError("pin artifact is malformed")
            info = archive.getinfo(names[0])
            if info.file_size > MAX_ARTIFACT_BYTES:
                raise PruneError("pin artifact is malformed")
            raw = archive.read(names[0])
    except (zipfile.BadZipFile, zipfile.LargeZipFile):
        raise PruneError("pin artifact is malformed") from None
    try:
        return json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise PruneError("pin artifact is malformed") from None


def validate_pin_document(
    document: object,
    now: datetime.datetime,
    max_age_seconds: int = PIN_MAX_AGE_SECONDS,
) -> tuple[set[str], datetime.datetime]:
    if not isinstance(document, dict) or set(document) != {"format", "generated_at", "store_hashes"}:
        raise PruneError("pin artifact is malformed")
    fmt = document.get("format")
    if not isinstance(fmt, int) or isinstance(fmt, bool) or fmt != PIN_FORMAT:
        raise PruneError("pin artifact is malformed")
    generated_at = parse_utc_datetime(document.get("generated_at"))
    if generated_at is None:
        raise PruneError("pin artifact is malformed")
    age = (now - generated_at).total_seconds()
    if age < -CLOCK_SKEW_SECONDS:
        raise PruneError("pin artifact is malformed")
    if age > max_age_seconds:
        raise PruneError("pin artifact is older than two days")
    hashes = document.get("store_hashes")
    if not isinstance(hashes, list):
        raise PruneError("pin artifact is malformed")
    if not hashes:
        raise PruneError("pin artifact is empty")
    if any(not isinstance(item, str) or not STORE_HASH_RE.match(item) for item in hashes):
        raise PruneError("pin artifact is malformed")
    if hashes != sorted(set(hashes)):
        raise PruneError("pin artifact is malformed")
    return set(hashes), generated_at


def select_newest_artifact(
    artifacts: list[dict],
    runs_by_id: dict[int, dict],
    workflow_path: str,
    now: datetime.datetime,
    max_age_seconds: int = PIN_MAX_AGE_SECONDS,
    artifact_name: str = PIN_ARTIFACT_NAME,
) -> tuple[dict, dict, datetime.datetime]:
    parsed: list[tuple[datetime.datetime, dict]] = []
    for artifact in artifacts:
        if not isinstance(artifact, dict):
            raise PruneError("pin artifact metadata is malformed")
        created_at = parse_utc_datetime(artifact.get("created_at"))
        if created_at is None:
            raise PruneError("pin artifact metadata is malformed")
        parsed.append((created_at, artifact))
    if not parsed:
        raise PruneError("pin artifact is missing")
    created_at, artifact = max(parsed, key=lambda item: item[0])
    if artifact.get("name") != artifact_name:
        raise PruneError("pin artifact is malformed")
    if artifact.get("expired") is True:
        raise PruneError("pin artifact is missing")
    if artifact.get("expired") is not False:
        raise PruneError("pin artifact metadata is malformed")
    if created_at - now > datetime.timedelta(seconds=CLOCK_SKEW_SECONDS):
        raise PruneError("pin artifact is malformed")
    if now - created_at > datetime.timedelta(seconds=max_age_seconds):
        raise PruneError("pin artifact is older than two days")
    workflow_run = artifact.get("workflow_run")
    if not isinstance(workflow_run, dict):
        raise PruneError("pin artifact is malformed")
    run_id = workflow_run.get("id")
    if not isinstance(run_id, int) or isinstance(run_id, bool) or run_id not in runs_by_id:
        raise PruneError("pin artifact was not produced by an accepted run")
    run = runs_by_id[run_id]
    if run.get("conclusion") != "success":
        raise PruneError("pin artifact was not produced by a successful run")
    if run.get("event") not in ("schedule", "workflow_dispatch"):
        raise PruneError("pin artifact was not produced by an accepted event")
    if run.get("head_branch") != "main" or workflow_run.get("head_branch") != "main":
        raise PruneError("pin artifact was not produced on main")
    if run.get("path") != workflow_path:
        raise PruneError("pin artifact was not produced by the pin workflow")
    if workflow_run.get("head_sha") != run.get("head_sha"):
        raise PruneError("pin artifact does not match its run")
    return artifact, run, created_at


def fetch_pin_hashes(
    now: datetime.datetime,
    pin_repo: str | None = None,
    workflow_file: str | None = None,
    artifact_name: str | None = None,
) -> tuple[set[str], datetime.datetime, datetime.datetime]:
    pin_repo = pin_repo or PIN_REPO
    workflow_file = workflow_file or PIN_WORKFLOW
    artifact_name = artifact_name or PIN_ARTIFACT_NAME
    workflow_path = f".github/workflows/{workflow_file}"
    repo_path = urllib.parse.quote(pin_repo, safe="/")
    workflow = github_get_json(
        f"/repos/{repo_path}/actions/workflows/{urllib.parse.quote(workflow_file, safe='')}",
        "reading the pin workflow",
    )
    if not isinstance(workflow, dict) or not isinstance(workflow.get("id"), int) or isinstance(workflow.get("id"), bool):
        raise PruneError("pin workflow is unavailable")
    if workflow.get("path") != workflow_path:
        raise PruneError("pin workflow path is not the approved one")
    workflow_id = workflow["id"]
    runs_by_id: dict[int, dict] = {}
    for event in ("schedule", "workflow_dispatch"):
        data = github_get_json(
            f"/repos/{repo_path}/actions/workflows/{workflow_id}/runs"
            f"?branch=main&status=success&event={event}&per_page=100",
            "listing pin workflow runs",
        )
        if not isinstance(data, dict) or not isinstance(data.get("workflow_runs"), list):
            raise PruneError("listing pin workflow runs returned an unexpected shape")
        for run in data["workflow_runs"]:
            if not isinstance(run, dict):
                raise PruneError("listing pin workflow runs returned an unexpected entry")
            if run.get("conclusion") != "success" or run.get("head_branch") != "main" or run.get("event") != event:
                continue
            if run.get("path") != workflow_path:
                continue
            run_id = run.get("id")
            head_sha = run.get("head_sha")
            if not isinstance(run_id, int) or isinstance(run_id, bool):
                raise PruneError("listing pin workflow runs returned an unexpected run")
            if not isinstance(head_sha, str) or not GITHUB_REV_RE.match(head_sha):
                raise PruneError("listing pin workflow runs returned an unexpected run")
            runs_by_id[run_id] = run
    if not runs_by_id:
        raise PruneError("no successful pin workflow run on main")
    data = github_get_json(
        f"/repos/{repo_path}/actions/artifacts?name={urllib.parse.quote(artifact_name, safe='')}&per_page=100",
        "listing pin artifacts",
    )
    if not isinstance(data, dict) or not isinstance(data.get("artifacts"), list):
        raise PruneError("listing pin artifacts returned an unexpected shape")
    artifact, _, artifact_created_at = select_newest_artifact(
        data["artifacts"],
        runs_by_id,
        workflow_path,
        now,
        artifact_name=artifact_name,
    )
    artifact_id = artifact.get("id")
    if not isinstance(artifact_id, int) or isinstance(artifact_id, bool):
        raise PruneError("pin artifact metadata is malformed")
    archive = download_artifact_zip(pin_repo, artifact_id)
    document = parse_pin_zip(archive)
    hashes, generated_at = validate_pin_document(document, now)
    return hashes, generated_at, artifact_created_at


def run_aws(*args: str, timeout: int = 600) -> str:
    command = ["aws", "--endpoint-url", ENDPOINT, *args]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        raise PruneError("the object store request timed out") from None
    if result.returncode != 0:
        raise PruneError(f"the object store request failed (exit {result.returncode})")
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


def parse_narinfo(store_hash: str, raw: bytes) -> dict:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise PruneError(f"cache narinfo {store_hash} is not valid UTF-8") from None
    fields: dict[str, str] = {}
    for line in text.splitlines():
        if ": " in line:
            key, value = line.split(": ", 1)
            fields[key] = value.strip()
    nar_url = fields.get("URL")
    if not nar_url:
        raise PruneError(f"cache narinfo {store_hash} has no URL")
    references = fields.get("References", "").split()
    return {"url": nar_url, "references": references}


def read_bucket_narinfo(store_hash: str) -> bytes:
    key = f"{store_hash}.narinfo"
    with tempfile.TemporaryDirectory(prefix="nix-cache-prune-narinfo-") as directory:
        path = os.path.join(directory, "narinfo")
        try:
            run_aws("s3api", "get-object", "--bucket", BUCKET, "--key", key, path, "--output", "json")
        except PruneError as error:
            raise PruneError(f"reading cache narinfo {store_hash} from the object store failed: {error}") from None
        try:
            with open(path, "rb") as handle:
                return handle.read()
        except OSError:
            raise PruneError(f"reading cache narinfo {store_hash} from the object store failed") from None


def fetch_narinfo(store_hash: str, objects: dict[str, dict]) -> dict:
    url = f"{CACHE_URL}/{store_hash}.narinfo"
    headers = {"User-Agent": "nix-cache-prune"}
    try:
        raw = http_get_bytes(url, headers, f"reading cache narinfo {store_hash}")
    except HttpError as error:
        if error.status != 404:
            raise
        info = parse_narinfo(store_hash, read_bucket_narinfo(store_hash))
        if info["url"] not in objects:
            info["orphan"] = True
            return info
        raise PruneError(
            f"reading cache narinfo {store_hash} failed with HTTP 404 although its NAR is still listed"
        ) from None
    return parse_narinfo(store_hash, raw)


def fetch_all_narinfos(objects: dict[str, dict]) -> dict[str, dict]:
    store_hashes = sorted(key[: -len(".narinfo")] for key in objects if key.endswith(".narinfo"))
    if not store_hashes:
        return {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=NARINFO_JOBS) as pool:
        results = list(pool.map(lambda store_hash: fetch_narinfo(store_hash, objects), store_hashes))
    return dict(zip(store_hashes, results))


def compute_keep_graph(
    objects: dict[str, dict],
    cutoff: datetime.datetime,
    pinned_hashes: set[str],
    narinfo_details: dict[str, dict] | None = None,
) -> tuple[dict[str, dict], dict[str, str]]:
    if narinfo_details is None:
        narinfo_details = fetch_all_narinfos(objects)
    narinfo_objects: dict[str, dict] = {}
    for key, entry in objects.items():
        if key.endswith(".narinfo"):
            narinfo_objects[key[: -len(".narinfo")]] = entry

    seeds: dict[str, set[str]] = {}
    for store_hash, entry in narinfo_objects.items():
        reasons: set[str] = set()
        if entry["last_modified"] >= cutoff:
            reasons.add("younger than the window")
        if store_hash in pinned_hashes:
            reasons.add("pinned by the pin artifact")
        if reasons:
            seeds[store_hash] = reasons

    keep_info: dict[str, dict] = {}
    keep_nar: dict[str, str] = {}
    parents: dict[str, str] = {}
    scheduled = set(seeds)
    frontier = sorted(seeds)

    def follow(store_hash: str, info: dict) -> None:
        for reference in info["references"]:
            if "-" not in reference:
                raise PruneError(f"cache narinfo {store_hash} has a malformed reference")
            ref_hash = reference.split("-", 1)[0]
            if f"{ref_hash}.narinfo" not in objects or ref_hash in scheduled:
                continue
            scheduled.add(ref_hash)
            parents[ref_hash] = store_hash
            frontier.append(ref_hash)

    for store_hash, info in sorted(narinfo_details.items()):
        if info.get("orphan"):
            follow(store_hash, info)

    while frontier:
        batch = frontier
        frontier = []
        for store_hash in batch:
            info = narinfo_details[store_hash]
            reasons = keep_info.setdefault(store_hash, {"reasons": set()})
            reasons["reasons"].update(seeds.get(store_hash, set()))
            keep_nar.setdefault(info["url"], store_hash)
            follow(store_hash, info)
    for store_hash in keep_info:
        if store_hash in pinned_hashes:
            keep_info[store_hash]["reasons"].add("pinned by the pin artifact")
    for store_hash, parent in parents.items():
        if store_hash in keep_info:
            keep_info[store_hash]["reasons"].add(f"referenced by store path {parent}")
    return keep_info, keep_nar


def plan_deletions(
    objects: dict[str, dict],
    cutoff: datetime.datetime,
    pinned_hashes: set[str],
) -> tuple[dict[str, dict], dict[str, str], list[str], dict[str, dict]]:
    narinfo_details = fetch_all_narinfos(objects)
    keep_info, keep_nar = compute_keep_graph(objects, cutoff, pinned_hashes, narinfo_details)
    orphans = {
        store_hash: info
        for store_hash, info in narinfo_details.items()
        if info.get("orphan")
    }
    deletes: list[str] = []
    for key, entry in sorted(objects.items()):
        if entry["last_modified"] >= cutoff:
            continue
        if key.endswith(".narinfo"):
            store_hash = key[: -len(".narinfo")]
            if store_hash not in keep_info:
                deletes.append(key)
        elif key.startswith("nar/"):
            if key not in keep_nar:
                deletes.append(key)
    return keep_info, keep_nar, sorted(deletes), orphans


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
                errors.append(str(error))
                break
        finally:
            if os.path.exists(payload_path):
                os.unlink(payload_path)
        data = json.loads(output) if output.strip() else {}
        failed = data.get("Errors") or []
        for entry in failed:
            errors.append(f"{entry.get('Key')}: {entry.get('Code')}")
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
    global TOKEN, GITHUB_API_URL, BUCKET, ENDPOINT, CACHE_URL, RETAIN_DAYS, DRY_RUN
    global PIN_REPO, PIN_WORKFLOW, PIN_ARTIFACT_NAME, NARINFO_JOBS

    TOKEN = env_value("GITHUB_TOKEN")
    GITHUB_API_URL = env_value("GITHUB_API_URL", GITHUB_API).rstrip("/")
    PIN_REPO = env_value("NIX_CACHE_PIN_REPO", PIN_REPO)
    PIN_WORKFLOW = env_value("NIX_CACHE_PIN_WORKFLOW", PIN_WORKFLOW)
    PIN_ARTIFACT_NAME = env_value("NIX_CACHE_PIN_ARTIFACT", PIN_ARTIFACT_NAME)
    BUCKET = env_value("NIX_CACHE_BUCKET")
    ENDPOINT = env_value("NIX_CACHE_R2_ENDPOINT")
    CACHE_URL = env_value("NIX_CACHE_URL", "https://nix.systemfsoftware.com").rstrip("/")
    RETAIN_DAYS = int(env_value("RETAIN_DAYS"))
    if RETAIN_DAYS < 1:
        raise PruneError("the retention window must be at least one day")
    DRY_RUN = env_value("DRY_RUN", "false").lower() in ("1", "true", "yes")
    NARINFO_JOBS = max(1, int(env_value("NIX_CACHE_NARINFO_JOBS", "32")))

    now = datetime.datetime.now(datetime.timezone.utc)
    cutoff = now - datetime.timedelta(days=RETAIN_DAYS)

    pinned_hashes, generated_at, artifact_created_at = fetch_pin_hashes(now, PIN_REPO, PIN_WORKFLOW, PIN_ARTIFACT_NAME)

    objects = list_bucket_objects()
    total_objects = len(objects)
    total_bytes = sum(entry["size"] for entry in objects.values())

    narinfo_keys = {key[: -len(".narinfo")]: entry for key, entry in objects.items() if key.endswith(".narinfo")}
    pinned_present = pinned_hashes & set(narinfo_keys)
    pinned_missing_hashes = sorted(pinned_hashes - pinned_present)

    keep_info, keep_nar, delete_keys, orphan_narinfos = plan_deletions(objects, cutoff, pinned_present)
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
    other_keys = [key for key in objects if not key.endswith(".narinfo") and not key.startswith("nar/")]
    other_bytes = sum(objects[key]["size"] for key in other_keys)

    lines: list[str] = []
    lines.append(f"# Nix cache prune — {'dry run' if DRY_RUN else 'run'}")
    lines.append("")
    lines.append(f"- Retention window: {RETAIN_DAYS} days (older than {cutoff.strftime('%Y-%m-%dT%H:%M:%SZ')} is expired)")
    lines.append(f"- Bucket before: {total_objects:,} objects, {human_bytes(total_bytes)} ({total_bytes:,} bytes)")
    lines.append(
        f"- Pin artifact: format {PIN_FORMAT}, made {generated_at.strftime('%Y-%m-%dT%H:%M:%SZ')} "
        f"(artifact {artifact_created_at.strftime('%Y-%m-%dT%H:%M:%SZ')}), {len(pinned_hashes):,} store-path hashes"
    )
    lines.append(
        f"- Pinned store paths: {len(pinned_hashes):,} hashes ({len(pinned_present):,} present, {len(pinned_missing_hashes):,} already absent)"
    )
    lines.append(
        f"- Kept: {young_narinfo_count + young_nar_count + len(old_kept_narinfo) + len(old_kept_nar):,} objects "
        f"({young_narinfo_count + young_nar_count:,} younger than the window, {len(old_kept_narinfo) + len(old_kept_nar):,} older but kept by a pin or reference), "
        f"{human_bytes(young_bytes + old_kept_bytes)}"
    )
    lines.append(f"- Other objects left untouched: {len(other_keys):,} objects, {human_bytes(other_bytes)}")
    lines.append(f"- Orphan narinfos (NAR absent from the bucket listing): {len(orphan_narinfos):,}")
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
        lines.append(f"- `{key}` — {age_days:.1f}d old, {human_bytes(entry['size'])} — nar archive for store path `{keep_nar[key]}`")
    lines.append("")
    lines.append(f"## Younger than the window (kept by age: {young_narinfo_count + young_nar_count:,} objects, {human_bytes(young_bytes)})")
    lines.append("Every object last modified on or after the cutoff is kept; it is not listed individually.")
    if pinned_missing_hashes:
        lines.append("")
        lines.append(f"## Pinned store paths already absent from the cache ({len(pinned_missing_hashes):,})")
        for store_hash in pinned_missing_hashes:
            lines.append(f"- `{store_hash}` — pinned by the pin artifact but the cache answers 404 for its narinfo")
    lines.append("")
    lines.append(f"## Orphan narinfos ({len(orphan_narinfos):,})")
    if not orphan_narinfos:
        lines.append("")
        lines.append("None.")
    for store_hash in sorted(orphan_narinfos):
        info = orphan_narinfos[store_hash]
        entry = narinfo_keys[store_hash]
        age_days = (now - entry["last_modified"]).total_seconds() / 86400.0
        pinned_label = "pinned" if store_hash in pinned_present else "not pinned"
        if store_hash in keep_info:
            outcome = f"kept ({describe_reasons(keep_info[store_hash]['reasons'])})"
        else:
            outcome = "would delete" if DRY_RUN else "delete"
        lines.append(
            f"- `{store_hash}.narinfo` — {age_days:.1f}d old, {human_bytes(entry['size'])}, {pinned_label} — "
            f"its NAR `{info['url']}` is not in the bucket listing; {outcome}"
        )
    lines.append("")

    errors: list[str] = []
    deleted = 0
    if not DRY_RUN and delete_keys:
        deleted, errors = delete_objects(delete_keys)
        lines.append(f"Deleted {deleted:,} of {len(delete_keys):,} planned objects.")
        if errors:
            lines.append(f"{len(errors):,} delete(s) failed:")
            for line in errors[:50]:
                lines.append(f"- {line}")
    if DRY_RUN:
        lines.append(f"A real run now would remove {len(delete_keys):,} objects ({human_bytes(delete_bytes)}).")
    append_report(lines)
    if errors:
        print(f"::error title=nix-cache-prune::{len(errors)} delete(s) failed", flush=True)
        return 1
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except PruneError as error:
        reason = str(error)
        print(f"::error title=nix-cache-prune::{reason}; nothing was deleted", flush=True)
        summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary_path:
            with open(summary_path, "a", encoding="utf-8") as handle:
                handle.write(f"Nix cache prune failed and deleted nothing: {reason}\n")
        sys.exit(1)
    except Exception:
        print("::error title=nix-cache-prune::unexpected script failure; nothing was deleted", flush=True)
        sys.exit(1)
