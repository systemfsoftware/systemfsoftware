---
title: dprint comes from the repo's nix flake, not npm
date: "2026-08-13"
module: systemfsoftware
problem_type: tooling_decision
component: tooling
severity: medium
applies_when:
  - Changing or bumping the dprint formatter version
  - Adding a native-binary tool to the check chain
  - Reviewing the third-party action allowlist
root_cause: blocked_postinstall_supply_chain_policy
resolution_type: dependency_update
related_components:
  - flake.nix
  - package.json
  - pnpm-workspace.yaml
  - .github/workflows/reusable-checks.yml
tags:
  - dprint
  - nix
  - flake
  - supply-chain
  - tooling
  - vendoring
---

# dprint comes from the repo's nix flake, not npm

## Context

`dprint` was a root pnpm devDependency (`^0.54.0`) whose postinstall is blocked by the repo's supply-chain policy (`pnpm-workspace.yaml` `allowBuilds`). The blocked postinstall means the npm package's binary never lands on PATH at `node_modules/.bin` — the tree was formatted by the binary at `node_modules/.pnpm/dprint@0.54.0/node_modules/@dprint/linux-x64-glibc/dprint`, reachable only through pnpm's internal layout. Every dprint invocation (root `format`/`format:check`, `check:local`, the pre-commit lint-staged step, and 25 per-package `"format": "dprint fmt"` scripts) was therefore either fragile or a bypass: the per-package scripts invoke `dprint` from PATH and would pick up any stray host binary of a different version.

## Candidates

1. **npm `dprint` wrapper with a blocked postinstall** — the status quo. Loser: the binary is not actually usable through pnpm's bin-linking (the postinstall that drops the platform binary is exactly what the policy blocks), so the dependency is a lie — a pinned version that cannot answer on a fresh clone, plus the `allowBuilds: dprint: false` entry it needs.
2. **Direct `@dprint/<platform>` npm packages** — the same postinstall problem, moved one level down: the platform packages are the ones whose install scripts drop native binaries, so the policy blocks them identically. Loser for the same reason as (1).
3. **nixpkgs `pkgs.dprint` (0.55.2, cargo-built)** — builds fast from cache and needs no vendoring, but the version differs from the one the tree is formatted with. Swapping the formatter version moves formatted output across the whole tree, conflating a tooling swap with a formatting change. Loser on the deciding criterion.
4. **The official GitHub release archive pinned at 0.54.0** — dprint publishes per-platform zip archives with SHA-256 sums in the release notes; `dprint/dprint` ships no flake of its own. Winner: byte-identical version to the one the tree is formatted with, obtained with no build script (the archive is one bare executable, `autoPatchelfHook` rewrites its interpreter), and no npm postinstall in the dependency graph.
5. **The fork's own flake, re-exported (`dprint-fork` input)** — systemfsoftware/dprint builds the sandboxed wrapper and the raw binary from source and carries the stand-down scrub this repo consumes. Winner, superseding (4): one formatter lineage for every consumer, built rather than downloaded, with no npm postinstall in the graph. The 0.54.0 → 0.65.0 move reflowed nothing on this tree.

Deciding criterion, originally: the formatter version the tree is formatted with, obtained without a build script the supply-chain policy blocks. Superseded in part: one lineage now decides — built from the fork flake, re-exported here, so the wrapper every consumer runs is the wrapper this repo runs.

## Guidance

- **dprint exists only as a flake package, built from source by the fork.** `flake.nix` takes `github:systemfsoftware/dprint` as the `dprint-fork` input (the fork's nixpkgs follows ours) and re-exports its sandboxed wrapper as `.#dprint` and its raw binary as `.#dprint-unwrapped`; the dev shell puts the wrapper on PATH. There is no `bin/dprint` entry point and no release-archive pin: scripts call `dprint` from PATH (inside `nix develop` or under direnv). CI lifts `kernel.apparmor_restrict_unprivileged_userns=0` for the static and docs lanes — the same lift the gritlint lane already applies — and runs the sandboxed wrapper, so CI formatting is confined exactly as local formatting is. Never add a `dprint` npm dependency back — the `allowBuilds` entry is gone with it.
- **The second native tool follows the same shape, one level up.** `comment-checker` is its own flake's source build (the input keeps its own nixpkgs, so the store path is the one comment-checker pushed to nix.systemfsoftware.com and substitutes rather than compiles; it once read a `nix/release-hashes.json` that comment-checker later deleted, which broke this flake twice), and it ships as the sandboxed wrapper — `.#comment-checker` — while `.#comment-checker-unwrapped` stays exposed for probing. The sandbox's path guard is recorded in [`../security-issues/unescaped-cwd-in-a-seatbelt-profile.md`](../security-issues/unescaped-cwd-in-a-seatbelt-profile.md).
- **Bumping the formatter is a deliberate act.** Move the `dprint-fork` input URL in `flake.nix` to the new fork commit, update `flake.lock`, then `pnpm format` and inspect the diff — a version move may legitimately reflow the tree, and that diff is the review. The 0.54.0 → 0.65.0 move reflowed nothing: `dprint check` at 0.65.0 passes the whole tree unchanged.
- **A third-party action was admitted for this.** `cachix/install-nix-action` is allowed because the runner image ships no nix and no GitHub-owned installer exists. The gate job holds `contents: read` only. It beat `DeterminateSystems/nix-installer-action` (installs a vendor distribution of Nix rather than upstream) and `nixbuild/nix-quick-install-action` (smaller ecosystem).

## Related

- `flake.nix` — the `dprint-fork` input and the `.#dprint` / `.#dprint-unwrapped` re-exports
- `CONTRIBUTING.md` — Setup section: the flake before lint/format
- `.github/workflows/reusable-checks.yml` — the gate job installs nix and puts the flake-built dprint on PATH
