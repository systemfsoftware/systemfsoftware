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

**Means:** the three caller-facing tools move into `systemfsoftware/smol-tools` as Effect TypeScript packages built to sandboxed flake binaries; systemfsoftware's reusable workflows take those binaries at a pinned revision; every remaining Deno program in systemfsoftware is ported in place to Node TypeScript and Deno is removed (KTD1–KTD4).

**Authority:** the owner's rulings in Key Decisions come first, then the standing law in `AGENTS.md` and `repos/constitution/`, then this plan's KTDs.

**Open blockers:** none.

**Stop conditions:**

- Stop if a ported tool's output differs from the Deno original on the same input (U3's differential cases) and the difference is not a recorded fix.
- Stop if a tool cannot run under the sandbox wrapper with the access its job needs (mutation writes reports into the caller's packages and spawns the caller's `stryker`).

**Execution profile:** two pull requests, in order. PR A in `systemfsoftware/smol-tools` (U1–U3). PR B in systemfsoftware (U4–U7) waits on PR A merging and its cache push succeeding. Caller pin bumps (U8) follow PR B. Evaluator changes (`.github/workflows`, `.github/actions`, `.claude/`) land in their own commits. Implementation lanes deliver commits; the lead opens, reviews and merges each PR.

## Product Contract

### Summary

Delete the `sfs-tools` composite action and the runtime checkout of `scripts/` it performs in every caller. Ship `classify-diff`, `test-timings` and `mutation` as binaries from `smol-tools`, pinned by revision. Port the rest of systemfsoftware's Deno programs to Node TypeScript and remove Deno, its config, its lockfile and its Nix builder.

### Problem Frame

`.github/actions/sfs-tools/action.yml` checks out systemfsoftware's `scripts/` with `actions/checkout` into `.sfs-tools` inside the caller's workspace, installs Deno with `denoland/setup-deno`, and writes shims that `deno run` that source. Three things follow:

- Callers execute systemfsoftware's unversioned source tree at CI time, coupled to its layout.
- The checkout writes foreign files into the caller's workspace. agent-retro's whole-repository `oxlint --type-aware .` lints them, and its `main` has failed on those 1547 errors since 2026-11-16, with every pull request failing the same way.
- `nix/deno-tool.nix` fetches Deno modules on first run (network at run time) and wraps with Deno permission flags only, not the org sandbox.

Deno also runs systemfsoftware-internal tooling: `.github/ci/*.ts`, `scripts/tools/workspace-map.ts`, `scripts/tools/deno-locks.sh`, the `deno test` suites run by `checks-lane`, the `oxlint-guard` and `git-subtrees` agent-plugin hooks, and `omp-typescript-discipline`'s checks.

### Requirements

- R1. A caller's CI never checks out systemfsoftware source and never installs Deno to run a shared tool. `.github/actions/sfs-tools/` is deleted.
- R2. `classify-diff`, `test-timings` and `mutation` are packages in `smol-tools`, each a flake output wrapped in the org sandbox (`nix/sandbox.nix`), built from locked inputs with no network at run time, and pushed to the org binary cache on every push to `smol-tools` main.
- R3. systemfsoftware's reusable workflows and actions run those tools from `smol-tools` at one pinned 40-character revision whose cache push succeeded, written in one place.
- R4. A shared tool writes nothing into the caller's workspace except outputs its job explicitly names (mutation's reports under each package's `reports/`, timings files passed by `--out`). Each sandbox wrapper grants only that access.
- R5. Ported tools keep their command-line contract: flags, `GITHUB_OUTPUT` keys (`scope`, `reason`, `jobs`), step-summary output and file formats, so the reusable workflows change only how the binary is found.
- R6. No Deno remains in systemfsoftware outside `repos/` and historical `docs/`: no `deno` invocation, `setup-deno`, `deno.jsonc`, `deno.lock`, `nix/deno-tool.nix`, `Deno.*` API or `jsr:` specifier.
- R7. `smol-tools` follows the org standards systemfsoftware's `AGENTS.md` names for production code: `@systemfsoftware/effect-cell-types` for workflow and cell contracts, `@systemfsoftware/effect-schema-vite` for Schema discovery and property tests, per-package `oxlint.config.ts` on the `all` preset, changesets, conventional commits, and a local gate.
- R8. Nothing private enters `smol-tools` (public): no Linear issue ids, private repository names or internal process names in code, comments, commits or PR text.

### Key Decisions

- KD1 (owner). Shared CI tools live in `smol-tools` (renamed from `pkg-layers`) as a monorepo, "instead of bespoke scripts".
- KD2 (owner). "Deno should be abolished and then all these smol tools are shipped as binaries via flakes and sandboxed." Asked whether that covers all of systemfsoftware in this push: "indeed".
- KD3 (owner). "The smol-tools repo will follow org standards tooling effect-cell-types et al."
- KD4 (cross-model design ruling). Callers keep depending on systemfsoftware's SHA-pinned reusable workflows; the defect is executing its source checkout. Tools are fetched as pinned binaries from the cache, never from a tarball or sparse checkout.

### Scope Boundaries

- **Out:** moving the reusable workflows out of systemfsoftware.
- **Separate repository, same wave:** the worktree hooks in `.config/wt.toml` run Deno scripts from the vendored `repos/worktrunk-scripts` (read-only here, REPO-S3). Their port happens in `systemfsoftware/worktrunk-scripts`, then a subtree pull. Until then `.config/wt.toml` is the one Deno use left, recorded on PR B.
- **Out:** callers' own copies of `checks-lane` (seven repositories pin `sfs-tools` with their own `ref`). U8 bumps them to call the binaries.

## Planning Contract

### Key Technical Decisions

- KTD1. **Runtime and build.** Each tool is Effect TypeScript on `@effect/platform-bun`, compiled with `bun build --compile` to a single binary, the build `pkg-layers` already uses, so the flake output carries no interpreter and no module fetch. `smol-tools` keeps pnpm for dependencies and Vitest for tests.
- KTD2. **Layout.** `packages/<tool>/` for `pkg-layers`, `classify-diff`, `test-timings` (with its `mutation-plan` module), `mutation`. One root `flake.nix` exposes `packages.<system>.<tool>` (sandboxed, default) and `<tool>-unwrapped`, and `checks.<system>.<tool>` running each package's tests and its sandbox probe. `nix/sandbox.nix` becomes a function of each tool's access (read-only workspace, explicit write paths, network allowlist).
- KTD3. **Sandbox access per tool.** `classify-diff`: read the paths file, write `GITHUB_OUTPUT` (the action passes it in), no network. `test-timings`: read the workspace, run `pnpm`, write only `--out` paths and `GITHUB_OUTPUT`/step summary, no network. `mutation`: read the workspace, write each target package's `reports/`, spawn the caller's `stryker`, network only to `api.github.com`.
- KTD4. **Pinning.** One `SMOL_TOOLS_REV` in systemfsoftware (a reusable-workflow `env` or a single action input default) names the revision. Each job runs `nix build --no-link --print-out-paths github:systemfsoftware/smol-tools/$SMOL_TOOLS_REV#<tool>` and puts the result on `PATH`, substituted from the org cache.
- KTD5. **Port APIs.** `@std/cli/parse-args` → `node:util` `parseArgs`; `@std/path` → `node:path`; `@std/fs/expand-glob` → `tinyglobby`; `@std/async/pool` → `Effect.forEach` with `concurrency`; `@std/yaml` → `yaml`; `@std/assert` and `Deno.test` → Vitest; `Deno.Command` → `@effect/platform` `Command`; file and env access through Effect platform services.
- KTD6. **Internal ports in place.** `.github/ci/pr-tests.ts`, `.github/ci/no-tests-before-merge.ts`, `scripts/tools/workspace-map.ts`, the `conflict-check` and `failure-summary` tests, and `mutation-probe.contract.test.ts` become Node TypeScript run by the repo's existing toolchain and Vitest. `scripts/tools/run.ts` and `stryker-reads.ts` have no importer and are deleted. `deno-locks.sh` and its `gate:repo`/`checks-lane` callers are deleted with the lockfile. The agent-plugin hooks (`oxlint-guard`, `git-subtrees`) and `omp-typescript-discipline`'s checks are ported under their own leaf governance.

### Assumptions

- The differential check in U3 compares each port against the Deno original on recorded inputs; once PR B deletes the originals, the recorded outputs stay as fixtures.
- A tool's tests that read systemfsoftware's tree (`test-timings.test.ts:808`, `mutation-probe.contract.test.ts:49`) are rewritten against fixtures in `smol-tools`.

## Implementation Units

### PR A — `systemfsoftware/smol-tools`

#### U1. Monorepo on org standards

- **Goal:** `pkg-layers` lives at `packages/pkg-layers/` in a pnpm workspace that meets R7.
- **Requirements:** R7, R8.
- **Files:** root `package.json`, `pnpm-workspace.yaml`, `flake.nix`, `nix/sandbox.nix`, `.github/workflows/{check,sandbox,nix-cache-push}.yml`, `packages/pkg-layers/**`, per-package `oxlint.config.ts`, `.changeset/`.
- **Approach:** move `bin/`, `src/`, `tests/` under the package; replace `.oxlintrc.json` with per-package `oxlint.config.ts` on the `all` preset; add `effect-cell-types` and `effect-schema-vite`; parameterize `nix/sandbox.nix` (KTD2). README and AGENTS describe the monorepo.
- **Verification:** `nix flake check -L` passes; `nix run .#pkg-layers -- check` behaves as before on the existing integration fixtures.

#### U2. Port the three tools

- **Goal:** `classify-diff`, `test-timings`, `mutation` exist as sandboxed binaries with their CLI contract intact.
- **Requirements:** R2, R4, R5, R7, R8.
- **Dependencies:** U1.
- **Files:** `packages/{classify-diff,test-timings,mutation}/**`, `flake.nix`.
- **Approach:** KTD1, KTD3, KTD5. Tool contracts (inputs, outputs, errors) are `effect-cell-types` cells; argument and file schemas are Effect Schema with property tests. Drop Linear ids and private names from comments (R8).
- **Test scenarios:** the existing Deno suites (`classify-diff.test.ts`, `test-timings.test.ts`) ported, with tree-coupled cases moved to fixtures; a sandbox probe per tool proving a write outside its granted paths and a disallowed network call both fail.
- **Verification:** each package's tests and `nix flake check -L` pass.

#### U3. Differential proof and cache push

- **Goal:** each port matches the Deno original, and the binaries are in the org cache.
- **Requirements:** R2, R5.
- **Dependencies:** U2.
- **Approach:** run each Deno original and each binary on the same recorded inputs (classify-diff path sets and events; test-timings `plan`/`part`/`merge` over a fixture workspace; mutation `run` with a stub `stryker`) and compare `GITHUB_OUTPUT`, stdout and files; keep the recorded pairs as fixtures. `nix-cache-push.yml` pushes all four tools.
- **Verification:** the differential cases pass; after merge, the cache push run succeeds and `nix build github:systemfsoftware/smol-tools/<sha>#classify-diff` substitutes from the cache.

### PR B — systemfsoftware (waits on PR A merged and its cache push green)

#### U4. Reusable workflows take the binaries

- **Goal:** R1, R3. Evaluator commit.
- **Files:** `.github/actions/classify-diff/action.yml`, `.github/workflows/{reusable-checks,reusable-nix,reusable-mutation,ci}.yml`, `.github/actions/checks-lane/action.yml`, `.github/actions/failure-summary/action.yml`; delete `.github/actions/sfs-tools/`.
- **Approach:** KTD4. Replace every `sfs-tools` use and every `deno run scripts/tools/…` with the pinned binary. `reusable-mutation.yml:142`'s `deno eval` becomes a shell or binary step. Reproduce hints (`reusable-checks.yml:365, 622`) name the smol-tools flake.
- **Verification:** systemfsoftware's own CI passes on the PR, and a step in its CI asserts `git status --porcelain --ignored` is unchanged across the tool steps.

#### U5. Port internal Deno programs

- **Goal:** KTD6.
- **Files:** `.github/ci/*.ts`, `scripts/tools/workspace-map.ts`, the Deno test files, `package.json` scripts; delete `scripts/tools/{classify-diff,test-timings,mutation-plan,mutation,run,stryker-reads}.ts`, `mutation-probe.mjs` if no longer used, `deno-locks.sh`.
- **Verification:** `pnpm check:local` passes; `pnpm map` prints the same map as before.

#### U6. Plugin hooks off Deno

- **Goal:** `agent-plugins/oxlint-guard`, `agent-plugins/git-subtrees`, `omp/plugins/omp-typescript-discipline` run without Deno. `.claude/settings.json` hook commands change in their own commit (Evaluator).
- **Verification:** each plugin's ported tests pass; each hook fires on a recorded payload with the same verdict as before.

#### U7. Remove Deno

- **Goal:** R6.
- **Files:** `scripts/deno.jsonc`, `scripts/deno.lock`, `nix/deno-tool.nix`, the flake's `test-timings` output and check, `nix.yml` and `nix-cache-push.yml` entries, dev-shell `deno`, `.vscode/settings.json`, `.gitignore`, `CONTRIBUTING.md`, `AGENTS.md`, `.github/AGENTS.md`.
- **Verification:** `git grep -nE '\bdeno\b|Deno\.|jsr:|setup-deno' -- . ':!repos' ':!docs' ':!CHANGELOG.md'` prints only `.config/wt.toml` (Scope Boundaries); `pnpm check:local` passes.

### After PR B

#### U8. Caller pin bumps

- **Goal:** callers stop reaching `sfs-tools`. agent-retro first.
- **Approach:** bump each caller's reusable-workflow pins to PR B's merge commit; replace the `sfs-tools` step in the seven callers' `checks-lane` copies with the pinned binaries.
- **Verification:** agent-retro's `main` CI goes green; each caller's PR CI is green.

## Verification Contract

- smol-tools: `nix flake check -L`, each package's Vitest suite, the differential fixtures, and the cache-push run on main.
- systemfsoftware: `pnpm check:local` after the last edit (REPO-D1); CI green on PR B; no local mutation runs (REPO-D3).
- The R6 grep above.

## Definition of Done

- U1–U8 meet their Verification lines.
- No Deno in systemfsoftware beyond `.config/wt.toml`, which is recorded on PR B with the worktrunk-scripts follow-up.
- agent-retro's `main` is green.
- No allowlist, baseline or path exemption was added anywhere to make a check pass.
- No abandoned-attempt code remains.

## Sources

- `.github/actions/sfs-tools/action.yml`, `.github/actions/classify-diff/action.yml`, `nix/deno-tool.nix`, `scripts/deno.jsonc`, `flake.nix`.
- `smol-tools`: `flake.nix`, `nix/sandbox.nix`, `bin/pkg-layers.ts`.
- `AGENTS.md` (Stack & Conventions), `repos/constitution/GRADERS.md`.
