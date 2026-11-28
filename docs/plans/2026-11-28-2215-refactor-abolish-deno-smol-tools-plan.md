---
title: "Shared CI tools ship as sandboxed smol-tools binaries, and Deno leaves the repository"
type: refactor
date: 2026-11-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Shared CI tools ship as sandboxed smol-tools binaries, and Deno leaves the repository

## Goal Capsule

**Objective:** A repository that calls systemfsoftware's reusable workflows runs its CI without fetching systemfsoftware source, without installing Deno, and without any file appearing in its own workspace that it did not write. Every small tool the org's CI runs is a versioned, sandboxed binary from the org Nix cache.

**Means:** the three caller-facing tools move into `systemfsoftware/smol-tools` as Effect TypeScript packages built to sandboxed flake binaries; systemfsoftware's reusable workflows realise those binaries from pinned store paths; every remaining Deno program in systemfsoftware, the vendored worktree hooks included, is ported to Node TypeScript and Deno is removed (KTD1–KTD7).

**Authority:** the owner's rulings in Key Decisions come first, then the standing law in `AGENTS.md` and `repos/constitution/`, then this plan's KTDs.

**Open blockers:** none.

**Stop conditions:**

- Stop if a ported tool's output differs from the Deno original on the same input (U3's differential cases) and the difference is not a recorded fix.
- Stop if a smol-tools binary needs network and workspace write in the same invocation; that is the collapsed sandbox KTD3 exists to prevent, so split the command instead.

**Execution profile:** four pull requests.

1. PR W in `systemfsoftware/worktrunk-scripts` (U0) and PR A in `systemfsoftware/smol-tools` (U1–U3) run in parallel.
2. PR W2 in systemfsoftware (U0b) is the subtree pull of PR W's merge commit plus `.config/wt.toml`. It is a subtree PR, so it lands with `queue/merge-commit`.
3. PR B in systemfsoftware (U4–U7) waits on PR A merged with its cache push green, on PR W2 merged, and on the pinned-Corepack change (`.github/actions/setup-node-runtime`, branch `ci/pinned-corepack`, no PR yet) reaching `main`. KTD2's `toolchain` relies on where that action puts Node and Corepack.
4. Caller pin bumps (U8) follow PR B.

Evaluator changes (`.github/workflows`, `.github/actions`, `.claude/`) land in their own commits. Implementation lanes deliver commits; the lead opens, reviews and merges each PR.

PR B can delete `scripts/tools/*.ts`, `scripts/deno.jsonc` and `.github/actions/sfs-tools/` in one step, ahead of U8. Every caller reaches those files only at a pinned commit. `sfs-tools` checks out `scripts/` at `ref: job.workflow_sha`, the calling reusable workflow's own commit (`.github/actions/sfs-tools/action.yml:3,9-11,27-30`). The seven callers' own `checks-lane` copies pin both the action (`sfs-tools@b146694efe11…`) and its `ref` (`21dfc32e9927…`) to commits reachable from `main`, as checked on 2026-11-28. Nothing resolves `main` at run time, so callers on old pins keep working until U8 moves them.

## Product Contract

### Summary

Delete the `sfs-tools` composite action and the runtime checkout of `scripts/` it performs in every caller. Ship `classify-diff`, `test-timings` and `mutation` as binaries from `smol-tools`, pinned by store path. Mutation's GitHub API calls and the caller's own Stryker runs leave the binary. Port the rest of systemfsoftware's Deno programs, and the worktree hooks it vendors, to Node TypeScript. Then remove Deno, its config, its lockfile and its Nix builder.

### Problem Frame

`.github/actions/sfs-tools/action.yml` checks out systemfsoftware's `scripts/` at the reusable workflow's commit with `actions/checkout` into `.sfs-tools` inside the caller's workspace, installs Deno with `denoland/setup-deno`, and writes shims that `deno run` that source. Three things follow:

- Callers run systemfsoftware's source tree at CI time. That ties them to systemfsoftware's `scripts/` layout and to Deno.
- The checkout writes foreign files into the caller's workspace. agent-retro runs `oxlint --type-aware .` over its whole repository, so it lints them. Its `main` has failed on those 1547 errors since 2026-11-16, and every pull request fails the same way.
- `nix/deno-tool.nix` fetches Deno modules on first run, so it needs network at run time. It wraps the tool with Deno permission flags only, not the org sandbox.

Deno also runs systemfsoftware-internal tooling: `.github/ci/*.ts`, `scripts/tools/workspace-map.ts`, `scripts/tools/deno-locks.sh`, the `deno test` suites run by `checks-lane`, the `oxlint-guard` and `git-subtrees` agent-plugin hooks, `omp-typescript-discipline`'s checks, and the worktree hooks `.config/wt.toml` runs from `repos/worktrunk-scripts` (`.config/wt.toml:2-18`, six `deno run` hooks).

### Requirements

- R1. A caller's CI never checks out systemfsoftware source and never installs Deno to run a shared tool. `.github/actions/sfs-tools/` is deleted.
- R2. `classify-diff`, `test-timings` and `mutation` are packages in `smol-tools`. Each ships as one or more flake outputs wrapped in the org sandbox (`nix/sandbox.nix`), built from locked inputs with no network at run time. Every push to `smol-tools` main pushes them to the org binary cache.
- R3. systemfsoftware's reusable workflows and actions take those tools from one pin file. The file names a `smol-tools` 40-character revision whose cache push succeeded, plus that revision's output store paths per system. The tools are realised from the cache and nothing is evaluated from source.
- R4. A smol-tools binary writes nothing into the caller's workspace. It writes only under `$RUNNER_TEMP` (its `--out` paths, `GITHUB_OUTPUT`, `GITHUB_STEP_SUMMARY`). The caller's own tools that a workflow step runs directly (Stryker, turbo, pnpm) write what they always wrote.
- R5. Ported tools keep their command-line contract: flags, `GITHUB_OUTPUT` keys (`scope`, `reason`, `jobs`), step-summary output and file formats. The exception is `mutation run`, which KTD3 splits. For the others, the reusable workflows change only how the binary is found and, where an `--out` path sat inside the workspace, where it points (R4).
- R6. No Deno remains in systemfsoftware outside historical `docs/` and `CHANGELOG.md`: no `deno` invocation, `setup-deno`, `deno.jsonc`, `deno.json`, `deno.lock`, `nix/deno-tool.nix`, `Deno.*` API or `jsr:` specifier. That holds in vendored `repos/worktrunk-scripts` too, after U0b's subtree pull. Other `repos/` trees are third-party and out of scope.
- R7. `smol-tools` follows the org standards that systemfsoftware's `AGENTS.md` names for production code: `@systemfsoftware/effect-cell-types` for workflow and cell contracts, `@systemfsoftware/effect-schema-vite` for Schema discovery and property tests, a per-package `oxlint.config.ts` on the `all` preset, changesets, conventional commits, and a local gate.
- R8. Nothing private enters `smol-tools` or `worktrunk-scripts` (both public): no Linear issue ids, private repository names or internal process names in code, comments, commits or PR text.

### Key Decisions

- KD1 (owner). Shared CI tools live in `smol-tools` (renamed from `pkg-layers`) as a monorepo, "instead of bespoke scripts".
- KD2 (owner). "Deno should be abolished and then all these smol tools are shipped as binaries via flakes and sandboxed." Asked whether that covers all of systemfsoftware in this push: "indeed". This plan leaves no Deno carve-out.
- KD3 (owner). "The smol-tools repo will follow org standards tooling effect-cell-types et al."
- KD4 (cross-model design ruling). Callers keep depending on systemfsoftware's SHA-pinned reusable workflows; the defect is executing its source checkout. Tools are fetched as pinned binaries from the cache, never from a tarball or sparse checkout.
- Earlier owner objection that led here: fetching systemfsoftware source into every caller "forces all repos to depend on systemfsoftware".

### Scope Boundaries

- **Out:** moving the reusable workflows out of systemfsoftware.
- **In, separate repository:** the worktree hooks. The port happens in `systemfsoftware/worktrunk-scripts` (U0), then a subtree pull (U0b). `repos/` stays read-only to hand edits (REPO-S3).
- **In, after PR B:** callers' own copies of `checks-lane` (seven repositories pin `sfs-tools` by SHA). U8 moves them to the binaries.

## Planning Contract

### Key Technical Decisions

- KTD1. **Runtime and build.** Each tool is Effect TypeScript on `@effect/platform-bun`. It is built the way `pkg-layers` is built today (`smol-tools/flake.nix:98-128`): `bun build <entry> --target=bun` bundles it to one file in `$out/lib/`, and the unwrapped output is a shell script that runs `exec ${pkgs.bun}/bin/bun <bundle> "$@"`. Do not use `bun build --compile`: Nix's strip and patchelf fixup corrupt the appended bundle, and each tool would carry its own copy of the runtime. Every store path involved is immutable, comes from the cache, and is visible inside the sandbox through `--ro-bind /nix/store`, so nothing is fetched at run time. `smol-tools` keeps pnpm for dependencies and Vitest for tests, as `pkg-layers` does.
- KTD2. **Layout.** `packages/<tool>/` for `pkg-layers`, `classify-diff`, `test-timings` (with its `mutation-plan` module) and `mutation`. One root `flake.nix` exposes `packages.<system>.<output>`, sandboxed and the default, alongside `<output>-unwrapped`. It also exposes `checks.<system>.<tool>`, which runs each package's tests and its sandbox probe. `nix/sandbox.nix` becomes a function of three access settings:
  - `network`: `false` by default; `true` shares the network whole.
  - `toolchain`: `false` by default. With `true`, before `--clearenv` the wrapper resolves `node` and `pnpm` with `command -v` and requires each to sit under `$RUNNER_TOOL_CACHE` or `$RUNNER_TEMP`. `setup-node-runtime` already enforces that: Node comes from `actions/setup-node` and the pinned Corepack's shims from `$RUNNER_TEMP/corepack/bin` (`setup-node-runtime/action.yml:19-49` on `ci/pinned-corepack`). A tool found anywhere else fails with a named error; outside CI the dev shell's toolchain is under `/nix/store`, which is already bound. The wrapper also resolves the host Corepack cache (`$COREPACK_HOME`, else `${XDG_CACHE_HOME:-$HOME/.cache}/node/corepack`) before `HOME` becomes `/tmp`.

    It read-only binds `$RUNNER_TOOL_CACHE` and the Corepack cache (`$RUNNER_TEMP` is already bound by `ciFiles`). It sets `COREPACK_HOME` to the bound cache and `PATH` to the two resolved `bin/` directories. The sandbox has no network, so pnpm must already be in that cache. `setup-node-runtime` puts it there when its store step runs `corepack pnpm` (`:60`), and a test-timings step has to run after that action.
  - `ciFiles`: read-write bind of `$RUNNER_TEMP`, with `GITHUB_OUTPUT`, `GITHUB_STEP_SUMMARY`, `GITHUB_REPOSITORY`, `GITHUB_SHA`, `GITHUB_SERVER_URL`, `GITHUB_RUN_ID` and, only where `network` is on, `GITHUB_TOKEN` passed through `--clearenv`.

  The existing settings stay: workspace (cwd) bound read-only, `--tmpfs /tmp`, `HOME=/tmp`, `TMPDIR=/tmp` (`smol-tools/nix/sandbox.nix:119-123`). There is no hostname allowlist, because bwrap and `sandbox-exec` cannot filter by host. No output turns on both `network` and `toolchain`, and no output binds the workspace writable.
- KTD3. **Sandbox access per output.**
  - `classify-diff`: `ciFiles`.
  - `test-timings`: `ciFiles` and `toolchain`. Only `plan` spawns pnpm: `pnpm ls`, the `pnpm exec node` config probes, and `pnpm exec stryker plan` into a temp dir under `/tmp` (`scripts/tools/test-timings.ts:541-556, 640-800, 897-972`). `part`, `merge`, `recent` and `latest` only read and write files (`test-timings.ts:974-1024`).
  - `mutation`: `ciFiles` only. It holds the pure decisions of today's `mutation run` as subcommands:
    - `decide`: the pre-plan gate (`scripts/tools/mutation.ts:405-416`, given the base and the changed directories) and the post-plan gate (`mutation.ts:432-445`, given `plan.json`, the scope and the budget). It prints `run`, `unchanged` or `deferred`, plus the scope.
    - `report`: builds `report.json` from the merged `mutation.json` or from a failed stage and its exit code, with the same reasons and counts as `mutation.ts:378-494`, and appends the step summary (`mutation.ts:545-546`).
  - `mutation-github` (second output of the `mutation` package): `ciFiles` and `network`. It holds the GitHub API calls:
    - `base`: the first-parent walk and check-run lookup of `mutation.ts:115-121, 144, 326-332`. It needs `git` from the Nix store and reads `.git` through the read-only workspace bind.
    - `post`: the `mutation/<pkg>` check runs and the `mutation-health` run of `mutation.ts:96-113, 537, 547-558`, built from the `report.json` files.

  The caller's own commands that `mutation run` spawned leave the binary and run as plain steps of `reusable-mutation.yml`, per package, in the original order and cwd: `corepack pnpm list --filter ...[base]` (`mutation.ts:334-343`), the upstream `turbo run build` (419), `stryker plan` (427), `stryker run` (449), `stryker merge` (456), and the copy of `stryker-incremental.json` into the package's `reports/` (461-464). They are the caller's code, the same as its test step, and keep their network and environment unchanged. KD2 holds: every smol tool is a sandboxed binary, and none of them runs caller code with network or workspace write.
- KTD4. **Pinning.** One evaluator action, `.github/actions/smol-tools/`, holds `pins.json`: `{ rev, paths: { <system>: { <output>: "/nix/store/…" } } }`. It covers every output and every system a systemfsoftware workflow runs on, `x86_64-linux` at least. The action runs `nix-store --realise` on the runner system's paths, substituting from the org cache with no flake evaluation and no source or tarball fetch. The org cache is not configured on the runner; each job sets it through `cachix/install-nix-action`'s `extra_nix_config` (`reusable-nix.yml:89-93`, `checks-lane/action.yml:24-27`). So the action holds that cache URL and key once. Where `nix` is absent it runs `cachix/install-nix-action@v31` with them. Where `nix` is present it passes them to `nix-store --realise` as `--option extra-substituters` and `--option extra-trusted-public-keys`. It then puts the realised paths' `bin/` on `PATH`. It fails with reason `tools-missing` when the system has no entry or the substitution fails. Every workflow and action, including `classify-diff`, `checks-lane` and the callers' `checks-lane` copies, uses this action, so the pin lives in one file.
- KTD5. **Port APIs.** `@std/cli/parse-args` → `node:util` `parseArgs`; `@std/path` → `node:path`; `@std/fs/expand-glob` → `tinyglobby`; `@std/async/pool` → `Effect.forEach` with `concurrency`; `@std/yaml` → `yaml`; `@std/assert` and `Deno.test` → Vitest; `Deno.Command` → `@effect/platform` `Command`; `fetch` → `@effect/platform` `HttpClient`. File and env access go through Effect platform services.
- KTD6. **Internal ports in place.** `.github/ci/pr-tests.ts`, `.github/ci/no-tests-before-merge.ts`, `scripts/tools/workspace-map.ts`, the `conflict-check` and `failure-summary` tests, and `mutation-probe.contract.test.ts` become Node TypeScript run by the repo's existing toolchain and Vitest. `scripts/tools/run.ts` and `stryker-reads.ts` have no importer and are deleted. `deno-locks.sh` is deleted with the lockfile, along with its `gate:repo` and `checks-lane` callers. The agent-plugin hooks (`oxlint-guard`, `git-subtrees`) and `omp-typescript-discipline`'s checks are ported under their own leaf governance.
- KTD7. **Worktree hooks.** The hooks in `worktrunk-scripts` are in-tree developer hooks. They create worktrees, copy the code index and run `pnpm install`, which needs both network and worktree write. They do not run in callers' CI. They follow KTD6: Node TypeScript, run in place from the vendored tree with `node <path>.ts`, which relies on Node's built-in type stripping. That needs Node 22.18 or newer; verify `node --version` on the host where `wt` runs before U0b. `@std/fs` and `@std/path` become `node:fs` and `node:path`, and `deno.json` and `deno.lock` are deleted. KD2's "shipped as binaries via flakes and sandboxed" applies to the tools shipped to CI. Sandboxing these hooks would give each one network and worktree write, which is the collapse KTD3 avoids. This scoping is flagged for the lead's review round rather than assumed.

### Assumptions

- The differential check in U3 compares each port against the Deno original on recorded inputs. Once PR B deletes the originals, the recorded outputs stay as fixtures.
- A tool's tests that read systemfsoftware's tree (`test-timings.test.ts:808`, `mutation-probe.contract.test.ts:49`) are rewritten against fixtures in `smol-tools`.
- Where a job installed Nix before the action ran, the runner user may pass `--option extra-substituters` (install-nix-action makes it a trusted user). U4 verifies this on systemfsoftware's own runners and U8 on each caller's runners; a refusal surfaces as `tools-missing`.

## Implementation Units

### PR W — `systemfsoftware/worktrunk-scripts`

#### U0. Worktree hooks off Deno

- **Goal:** every script under `scripts/` runs with `node` and no Deno (KTD7).
- **Requirements:** R6, R8.
- **Files:** `scripts/**/*.ts`, `deno.json`, `deno.lock`, `package.json`, `.husky/*`, `.github/workflows/*` (its own Evaluator commit), `AGENTS.md`, `CONTRIBUTING.md`, README.
- **Approach:** KTD5 and KTD7 under that repository's own governance. The commitlint and husky tasks move from `deno run npm:` to pnpm scripts.
- **Test scenarios:** the existing `deno test` cases, ported.
- **Verification:** the repo's tests pass. A fresh `wt switch --create` in a scratch clone that uses the hooks runs every hook green. `git grep -nE '\bdeno\b|Deno\.|jsr:'` prints nothing outside historical docs.

### PR W2 — systemfsoftware (waits on PR W merged)

#### U0b. Subtree pull and hook commands

- **Goal:** `repos/worktrunk-scripts` matches PR W's merge commit, and `.config/wt.toml` calls `node`.
- **Files:** `repos/worktrunk-scripts/**` through the documented subtree pull only (REPO-S3), plus `.config/wt.toml`.
- **Verification:** `wt switch --create` in this repository runs every hook green. `git grep -nE '\bdeno\b|Deno\.|jsr:' -- repos/worktrunk-scripts .config` prints nothing outside historical docs.

### PR A — `systemfsoftware/smol-tools`

#### U1. Monorepo on org standards

- **Goal:** `pkg-layers` lives at `packages/pkg-layers/` in a pnpm workspace that meets R7.
- **Requirements:** R7, R8.
- **Files:** root `package.json`, `pnpm-workspace.yaml`, `flake.nix`, `nix/sandbox.nix`, `.github/workflows/{check,sandbox,nix-cache-push}.yml`, `packages/pkg-layers/**`, per-package `oxlint.config.ts`, `.changeset/`.
- **Approach:**
  - Move `bin/`, `src/` and `tests/` under the package.
  - Replace `.oxlintrc.json` with a per-package `oxlint.config.ts` on the `all` preset.
  - Add `effect-cell-types` and `effect-schema-vite`.
  - Turn `nix/sandbox.nix` into the function KTD2 describes; `pkg-layers` keeps today's access, with all three new settings off.
  - Rewrite README and AGENTS to describe the monorepo.
- **Verification:** `nix flake check -L` passes, and `nix run .#pkg-layers -- check` behaves as before on the existing integration fixtures.

#### U2. Port the three tools

- **Goal:** `classify-diff`, `test-timings`, `mutation` and `mutation-github` exist as sandboxed outputs. The contract of the first two is intact, and mutation is split per KTD3.
- **Requirements:** R2, R4, R5, R7, R8.
- **Dependencies:** U1.
- **Files:** `packages/{classify-diff,test-timings,mutation}/**`, `flake.nix`.
- **Approach:** KTD1, KTD3 and KTD5. Tool contracts (inputs, outputs, errors) are `effect-cell-types` cells. Argument and file schemas are Effect Schema with property tests. `mutation-github` talks to the API through an `HttpClient` layer, so tests can swap in a stub. Drop Linear ids and private names from comments (R8).
- **Test scenarios:**
  - The existing Deno suites (`classify-diff.test.ts`, `test-timings.test.ts`), ported, with the cases that read systemfsoftware's tree moved to fixtures.
  - `mutation decide` and `mutation report` cover every outcome of `mutation.ts:378-494`: unchanged, deferred, tested, invalid, and a crash at each stage.
  - `mutation-github post` request bodies match `mutation.ts:104-111`.
  - One sandbox probe per output proves three things fail: a write into the workspace, a write outside `$RUNNER_TEMP` and `/tmp`, and, where `network` is off, a network call. For `test-timings`, the probe also proves two things on a fixture laid out like `setup-node-runtime`'s, with pnpm already in the Corepack cache: `pnpm ls` runs under `toolchain`, and a `node` outside `$RUNNER_TOOL_CACHE`/`$RUNNER_TEMP` is refused.
- **Verification:** each package's tests and `nix flake check -L` pass.

#### U3. Differential proof and cache push

- **Goal:** each port matches the Deno original, and the binaries are in the org cache.
- **Requirements:** R2, R5.
- **Dependencies:** U2.
- **Approach:**
  - Run each Deno original and each binary on the same recorded inputs, then compare `GITHUB_OUTPUT`, stdout and files:
    - `classify-diff`: path sets and events.
    - `test-timings`: `plan`, `part` and `merge` over a fixture workspace.
    - `mutation`: the original `mutation run`, against a stub `stryker` and `corepack` on `PATH`, and the KTD3 step sequence driven by a test harness with the same stubs. Compare `report.json` and the step summary. The original's network calls cannot be pointed at a stub, so the check-run bodies are covered by U2's unit test instead.
  - Keep the recorded pairs as fixtures.
  - `nix-cache-push.yml` pushes all four outputs and prints each output's store path per system for U4's `pins.json`.
- **Verification:** the differential cases pass. After merge, the cache push run succeeds, and `nix-store --realise <printed path>` substitutes from the cache on a clean runner.

### PR B — systemfsoftware (waits on PR A merged with its cache push green, PR W2 merged, and `setup-node-runtime` on `main`)

#### U4. Reusable workflows take the binaries

- **Goal:** R1, R3, R4. Evaluator commit.
- **Files:**
  - Add `.github/actions/smol-tools/{action.yml,pins.json}`.
  - Change `.github/actions/classify-diff/action.yml`, `.github/workflows/{reusable-checks,reusable-nix,reusable-mutation,ci}.yml`, `.github/actions/checks-lane/action.yml` and `.github/actions/failure-summary/action.yml`.
  - Delete `.github/actions/sfs-tools/`.
- **Approach:**
  - KTD4. Replace every `sfs-tools` use and every `deno run scripts/tools/…` with the `smol-tools` action.
  - Move any `--out` path inside the workspace to `$RUNNER_TEMP` (R4).
  - Rewrite `reusable-mutation.yml`'s mutation step as the KTD3 per-package sequence, preserving the `--out "$RUNNER_TEMP/mutation-out"` layout. Its `deno eval` at line 142 becomes `jq`.
  - In `failure-summary`, replace `tools-ref-missing` with `tools-missing`, and add the reason to the closed set in `.github/AGENTS.md`.
  - Point the reproduce hints (`reusable-checks.yml:365, 622`) at the smol-tools flake.
- **Verification:**
  - systemfsoftware's own CI passes on the PR.
  - A step in that CI asserts that `git status --porcelain --ignored` is the same before and after the tool steps.
  - After merge, a `workflow_dispatch` of the mutation workflow on `main` succeeds. Its `report.json` outcomes match the previous scheduled run's for packages with no change in between (REPO-D3: CI only).

#### U5. Port internal Deno programs

- **Goal:** KTD6.
- **Files:** `.github/ci/*.ts`, `scripts/tools/workspace-map.ts`, the Deno test files and the `package.json` scripts. Delete `scripts/tools/{classify-diff,test-timings,mutation-plan,mutation,run,stryker-reads}.ts`, `mutation-probe.mjs` if nothing uses it any more, and `deno-locks.sh`.
- **Verification:** `pnpm check:local` passes, and `pnpm map` prints the same map as before.

#### U6. Plugin hooks off Deno

- **Goal:** `agent-plugins/oxlint-guard`, `agent-plugins/git-subtrees` and `omp/plugins/omp-typescript-discipline` run without Deno. The `.claude/settings.json` hook commands change in their own commit (Evaluator).
- **Verification:** each plugin's ported tests pass, and each hook gives the same verdict as before on a recorded payload.

#### U7. Remove Deno

- **Goal:** R6.
- **Files:** `scripts/deno.jsonc`, `scripts/deno.lock`, `nix/deno-tool.nix`, the flake's `test-timings` output and check, the `nix.yml` and `nix-cache-push.yml` entries, `deno` in the dev shell, `.vscode/settings.json`, `.gitignore`, `CONTRIBUTING.md`, `AGENTS.md` and `.github/AGENTS.md`.
- **Verification:** both `git grep -nE '\bdeno\b|Deno\.|jsr:|setup-deno' -- . ':!repos' ':!docs' ':!CHANGELOG.md'` and `git grep -nE '\bdeno\b|Deno\.|jsr:|setup-deno' -- repos/worktrunk-scripts ':!repos/worktrunk-scripts/docs' ':!repos/worktrunk-scripts/repos'` print nothing, and `pnpm check:local` passes.

### After PR B

#### U8. Caller pin bumps

- **Goal:** callers stop reaching `sfs-tools`, starting with agent-retro.
- **Approach:** bump each caller's reusable-workflow pins to PR B's merge commit. In the seven callers' `checks-lane` copies, replace the `sfs-tools` step with `systemfsoftware/systemfsoftware/.github/actions/smol-tools@<PR B merge SHA>`.
- **Verification:** agent-retro's `main` CI goes green, and each caller's PR CI is green.

## Verification Contract

- smol-tools: `nix flake check -L`, each package's Vitest suite, the differential fixtures, and the cache-push run on main.
- worktrunk-scripts: its tests and the `wt switch --create` hook run.
- systemfsoftware: `pnpm check:local` after the last edit (REPO-D1), CI green on PR W2 and PR B, and no local mutation runs (REPO-D3).
- The R6 grep in U7.

## Definition of Done

- U0–U8 meet their Verification lines.
- No Deno remains anywhere in systemfsoftware, vendored `repos/worktrunk-scripts` included.
- agent-retro's `main` is green.
- No allowlist, baseline or path exemption was added anywhere to make a check pass.
- No abandoned-attempt code remains.

## Sources

- `.github/actions/sfs-tools/action.yml`, `.github/actions/classify-diff/action.yml`, `.github/workflows/reusable-mutation.yml`, `nix/deno-tool.nix`, `scripts/deno.jsonc`, `scripts/tools/{mutation,test-timings}.ts`, `flake.nix` and `.config/wt.toml` at systemfsoftware `origin/main`.
- The seven callers' `.github/actions/checks-lane/action.yml` (effect-memfs, effect-readiness, discern, rx-effect, hex-schema, npm-package, effect-daemon), read on 2026-11-28.
- `smol-tools`: `flake.nix`, `nix/sandbox.nix`, `bin/pkg-layers.ts`.
- `repos/worktrunk-scripts/deno.json`, `scripts/*.ts`.
- `AGENTS.md` (Stack & Conventions), `repos/constitution/GRADERS.md`.
