---
title: Replace package-layers with dependency-cruiser - Plan
type: refactor
date: 2026-12-20
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Replace package-layers with dependency-cruiser - Plan

## Goal Capsule

- **Objective:** Package-layer boundaries stay enforced through dependency-cruiser, with no bespoke layer-checking tool left in the repository.
- **Means:** Express the live boundary rules in one root dependency-cruiser configuration, wire the existing gate to it, and delete the custom checker (KTD1).
- **Authority:** This plan, repository `AGENTS.md` and `CODING_STANDARDS.md`, and the `dependency-cruiser-ops` rule-proof workflow. The user directed replacing the custom checker with dependency-cruiser rather than moving it.
- **Execution profile:** One pull request with the plan committed alongside the code. Three units in order: U1, then U2, then U3.
- **Stop condition:** `pnpm gate:layers` passes on the current tree and refuses planted violations for every rule; `tooling/package-layers`, `package-layers.json`, and their workspace and lockfile entries are gone; no active reference remains.
- **Finishes and ships:** The implementing agent completes and ships the change in one pull request; repository review and merge flow lands it.

## Product Contract

### Summary

Replace the repository's custom package-layer checker with dependency-cruiser. Four boundary rules and one unresolved-import rule run from a root config over production sources under `packages/`; `pnpm gate:layers`, `check:local`, `check:ci`, and the CI `layers` lane keep their current names. `tooling/package-layers` and `package-layers.json` are deleted.

### Problem Frame

`@systemfsoftware/tooling-package-layers` is a private Effect application, its fixture tree, its bin tests, and a separate JSON map that only this repository consumes. It enforces boundaries that dependency-cruiser already resolves from the import graph. Keeping the custom checker and map adds a second implementation, a second cache-free check path, and maintenance work without a boundary dependency-cruiser cannot express.

### Requirements

**Boundary enforcement**

- R1. `gate:layers` fails when production source in a `core` package statically imports a `harness` or `spec-trace` package, and when production source in a `harness` package statically imports a `core` or `spec-trace` package; type-only and dynamic imports are outside the rule. `spec-trace` may import `core` and `harness`.
- R2. A production import that dependency-cruiser cannot resolve fails `gate:layers` instead of passing silently.

**Gate and tooling**

- R3. `pnpm gate:layers`, and through it `check:local`, `check:ci`, and the CI `layers` lane, run dependency-cruiser over `packages` using the org flake's sandboxed `depcruise` binary, with no npm dependency added for it.
- R4. `tooling/package-layers`, `package-layers.json`, and their workspace and lockfile entries are deleted, and no active file under the repository references them.

### Scope Boundaries

- Retired with the tool, not reimplemented: `SchemaLawVitest` for the absent `effect-schema-law` package, the empty `extracted` and `frontend` layer lists, and the manifest-integrity findings (`MapRefused`, `ManifestRefused`, `DuplicateName`, `DuplicateManifest`, `MissingPackage`, `UnmappedPackage`). Layer membership now lives explicitly in the config; a new package joins a layer by being added to its folder list. Evidence that would change this: package-map integrity becomes a requirement again.
- Not built: additional dependency-cruiser rules such as runtime cycles or orphan detection; a new CI job, test suite, or committed probe script; package-folder moves; changes to `smol-tools`.

### Risks & Dependencies

- The sandboxed `depcruise` wrapper binds `node_modules/.cache/dependency-cruiser` writable only when `node_modules` exists. The CI `layers` lane already installs dependencies, and local `gate:layers` runs after `pnpm install`.
- Adding the flake input requires `flake.lock` regeneration and a reachable Nix cache or source build of `github:systemfsoftware/dependency-cruiser`; not following `nixpkgs` keeps the derivation identical to the published cache.
- Workspace packages resolve through their `@systemfsoftware/source` export condition and `.js` import specifiers resolve to `.ts` files; if an import still fails resolution, fix the resolver options before trusting a green run.

### Sources / Research

- `tooling/package-layers/README.md` defines the old forbidden pairs, layer lists, findings, and exit codes; `package-layers.json` names 16 `core`, 8 `harness`, and 3 `spec-trace` packages, all present under `packages/`, while all 23 `extracted` and 3 `frontend` packages are absent.
- `package.json` defines `gate:layers` as the Bun CLI plus its bin tests, and `check:local`/`check:ci` call `pnpm gate:layers`; `.github/workflows/ci.yml` runs `corepack pnpm gate:layers` in the `layers` lane; `.github/actions/checks-lane/action.yml` supplies Bun from the flake for that lane.
- `github:systemfsoftware/dependency-cruiser` exposes the sandboxed `dependency-cruiser` package and unwrapped variant, using the repository's bubblewrap wrapper; `depcruise --version` reports 18.9.0.
- Dependency-cruiser 18.9.0 probes: workspace imports resolve through the `@systemfsoftware/source` condition, `.js` specifiers resolve to `.ts`, workspace edges carry the `undetermined` dependency type, and `exclude` patterns with nested quantifiers such as `(?:[^/]+/){1,2}` are refused as slow while separate depth-1 and depth-2 patterns are accepted.
- `dependency-cruiser-ops` skill: target configuration skeleton, `rule-coverage.ts`, `probe-rule.ts`, and silent-failure catalogue (transpiler presence, exports fields, source conditions, cache strategy, test-fixture scope).

## Planning Contract

### Key Technical Decisions

- KTD1. **Replace the custom layer checker with dependency-cruiser and delete it.** (session-settled: user-directed — chosen over moving or keeping `@systemfsoftware/tooling-package-layers`: dependency-cruiser already enforces import boundaries, so the custom checker is redundant.) Governs R1, R2, R4.
- KTD2. **One root `.dependency-cruiser.cjs` encodes the live layer boundaries over production source.** It defines folder-list constants for the three layers present in the tree (`extracted` and `frontend` have no packages and are omitted), four error rules named for what they forbid (`core-reaches-harness`, `core-reaches-spec-trace`, `harness-reaches-core`, `harness-reaches-spec-trace`), and `no-unresolvable-import`. Each boundary rule matches `from` production files in the source layer (`src/` or `lib/`) to paths under a target-layer package folder (anchored at a `/` boundary), excluding `type-only` and `dynamic-import` dependency types; no baseline or ignore list is added. Options set `doNotFollow: node_modules`, anchored depth-1 and depth-2 build-output excludes, anchored `tests/`, `test-types/`, `__tests__/`, `__fixtures__/`, `*.test.*`/`*.spec.*`, and oxlint fixture-project excludes, `tsPreCompilationDeps: 'specify'`, `exportsFields: ['exports']` with `conditionNames` starting with `@systemfsoftware/source`, no `tsConfig` (the repository has no root tsconfig or path aliases), `skipAnalysisNotInRules: true`, and a content cache at `node_modules/.cache/dependency-cruiser`. Excluding dynamic imports keeps the repository's test-helper dynamic imports from core production files to harness packages allowed, matching the old gate's `devDependencies` allowance; type-only edges are excluded because the boundary is runtime.
- KTD3. **Install dependency-cruiser from its org flake and keep it out of npm.** Add the `github:systemfsoftware/dependency-cruiser` flake input without `nixpkgs.follows` so the sandboxed package matches the published cache, expose its `dependency-cruiser` package through flake `packages` and the dev shell, and have the checks-lane `layers` lane build `.#dependency-cruiser` and add its `bin` to `GITHUB_PATH`. Keep the existing `corepack pnpm gate:layers` command in `ci.yml`. Because the flake package wraps `depcruise` in bubblewrap, add `layers` to the Ubuntu AppArmor unprivileged-userns step.

### Layer Folder Map

- `core` (16): `packages/effect-cell-types`, `packages/toolchain/tsconfig`, `packages/toolchain/tsdown-config`, `packages/toolchain/vitest-config`, `packages/toolchain/stryker-config`, `packages/oxlint-presets/oxlint-config-recommended`, `packages/oxlint-presets/oxlint-config-cell-architecture`, `packages/oxlint-presets/oxlint-config-dmmf`, `packages/oxlint-presets/oxlint-config-rule-authoring`, `packages/oxlint-plugin/oxlint-plugin-cell-architecture`, `packages/oxlint-plugin/oxlint-plugin-dmmf-workflow`, `packages/oxlint-plugin/oxlint-plugin-effect-platform`, `packages/oxlint-plugin/oxlint-plugin-effect-schema`, `packages/oxlint-plugin/oxlint-plugin-test-discipline`, `packages/oxlint-plugin/import-origin`, `packages/oxlint-plugin/make-boundary`.
- `harness` (8): `packages/runner/vitest`, `packages/runner/vitest-conformance`, `packages/sim/effect-sim-kernel`, `packages/sim/effect-sim-kernel-tests`, `packages/sim/conformance-spec`, `packages/effect-spec-runtime`, `packages/gherkin/effect-gherkin-spec`, `packages/alchemy-stack-layer`.
- `spec-trace` (3): `packages/trace/trace-taxonomy`, `packages/trace/trace-spec`, `packages/sim/differential-spec`.

### Sequencing

U1 proves every rule red before U2 changes the gate command, and U3 deletes the legacy checker only after the wired gate is green through U2.

## Implementation Units

### U1. Add the dependency-cruiser package and layer configuration

- **Goal:** The workspace exposes the org sandboxed `depcruise`, and `.dependency-cruiser.cjs` encodes the live layer rules with every rule proven to fire.
- **Requirements:** R1, R2, R3; KTD1, KTD2, KTD3.
- **Dependencies:** None.
- **Files:** `flake.nix`, `flake.lock`, `.dependency-cruiser.cjs`.
- **Approach:**
  1. Add `dependency-cruiser.url = "github:systemfsoftware/dependency-cruiser"` without `nixpkgs.follows`, with a comment matching the comment-checker cache-preservation rationale; expose `dependency-cruiser.packages.<system>.dependency-cruiser` in flake `packages` and add it to `devShells.default` packages; regenerate `flake.lock` with `nix flake lock`.
  2. Create `.dependency-cruiser.cjs` with the layer folder constants, four boundary rules, and `no-unresolvable-import` from KTD2 and the Layer Folder Map; use severity `error` and a comment on every rule. Use separate anchored depth-1 and depth-2 build-output patterns and anchored test/fixture patterns; do not use nested-quantifier excludes.
  3. From the dev shell after dependencies are installed, run the full cruise, the `dependency-cruiser-ops` rule-coverage script, and a probe for every rule before changing any gate command. Remove any probe files left by an interrupted run.
- **Execution note:** Prove the new rules red with the probes before deleting the legacy checker in U3.
- **Patterns to follow:** `dependency-cruiser-ops` `references/target-config.md` config shape; comment-checker flake input comment/cache pattern; existing dev-shell tool list in `flake.nix`; checks-lane dprint step for flake bin wiring.
- **Test scenarios:**
  - A probe file in `packages/effect-cell-types/src` importing `@systemfsoftware/vitest` produces `core-reaches-harness` (`probe-rule.ts` exits 0).
  - A probe file in `packages/effect-cell-types/src` importing `../../trace/trace-taxonomy/src/mod.ts` produces `core-reaches-spec-trace`.
  - A probe file in `packages/effect-spec-runtime/src` importing `@systemfsoftware/vitest-config` produces `harness-reaches-core`.
  - A probe file in `packages/effect-spec-runtime/src` importing `../../sim/differential-spec/src/mod.ts` produces `harness-reaches-spec-trace`.
  - A probe file in a core `src` folder importing a nonexistent package name produces `no-unresolvable-import`.
  - The full cruise exits 0 on the current tree, including existing `spec-trace` imports of `core` and `harness` packages and core's dynamic test-helper imports.
  - `rule-coverage.ts` exits 0, finds the TypeScript transpiler, reports matches for every rule, and assigns unresolved imports to `no-unresolvable-import`.
  - The excluded fixture project under `packages/oxlint-presets/oxlint-config-recommended/ui-state-fixture` does not fail the cruise despite its deliberate unresolvable specifiers.
- **Verification:** `depcruise --version` in the dev shell prints 18.9.0; the full cruise is green; rule coverage and all five probes exit 0; no probe file or config cache artifact is left tracked.

### U2. Route the gate and CI layers lane through dependency-cruiser

- **Goal:** `gate:layers` and the CI `layers` lane execute dependency-cruiser from the flake package, while the existing entry points keep their names.
- **Requirements:** R3; KTD1, KTD3.
- **Dependencies:** U1.
- **Files:** `package.json`, `.github/actions/checks-lane/action.yml`.
- **Approach:**
  1. Change `gate:layers` to `depcruise --config .dependency-cruiser.cjs --output-type err packages`; leave `check:local` and `check:ci` calling `pnpm gate:layers`.
  2. In the checks-lane `layers` steps, keep `install-deps` and Nix setup and replace the Bun build with a dependency-cruiser flake build that adds its `bin` directory to `GITHUB_PATH`.
  3. Add the `layers` lane to the Ubuntu AppArmor unprivileged-userns step so the bubblewrap wrapper can create namespaces on hosted runners; leave `.github/workflows/ci.yml` unchanged.
- **Execution note:** This unit is wiring; prove the wired command both passes clean and fails on a planted violation rather than adding unit coverage.
- **Patterns to follow:** Existing `dprint from the flake` step in `.github/actions/checks-lane/action.yml`; `gate:layers` invocation in `.github/workflows/ci.yml`.
- **Test scenarios:**
  - On the clean tree, `pnpm gate:layers` exits 0 through the flake-provided `depcruise`.
  - With a temporary probe file planted in a core package's `src` importing a harness package, `pnpm gate:layers` exits nonzero and names `core-reaches-harness`; after removing the file it exits 0.
- **Verification:** `check:local` and `check:ci` still call `pnpm gate:layers`; the `layers` lane action builds `.#dependency-cruiser`, puts its bin on `PATH`, and includes its userns setup; `ci.yml` still dispatches `corepack pnpm gate:layers`.

### U3. Delete the legacy checker and its map

- **Goal:** The old tool, map, workspace entry, and lockfile importer are removed with no active references left.
- **Requirements:** R4; KTD1.
- **Dependencies:** U2.
- **Files:** delete `tooling/package-layers/**`; delete `package-layers.json`; modify `pnpm-workspace.yaml`; modify `pnpm-lock.yaml`.
- **Approach:**
  1. Delete `tooling/package-layers/` and `package-layers.json`.
  2. Remove the `tooling/*` entry from `pnpm-workspace.yaml` and remove the now-empty `tooling/` directory.
  3. Regenerate `pnpm-lock.yaml` with `pnpm install --lockfile-only` (no update flag) so the workspace importer and package references disappear without bumping third-party pins; confirm `pnpm install --frozen-lockfile` passes.
- **Test expectation:** none -- this unit deletes the legacy implementation, data, and workspace wiring; replacement boundary behavior is proved in U1 and U2.
- **Verification:** `tooling/package-layers` and `package-layers.json` are absent; `pnpm gate:layers` remains green; `pnpm install --frozen-lockfile` passes; active files outside `docs/plans/` contain no `tooling-package-layers` or `package-layers` reference.

## Verification Contract

| Check               | Command / method                                                                                                                                                       | Pass condition                                                                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Flake binary        | `nix develop --command depcruise --version` (or `.#dependency-cruiser` bin)                                                                                            | Reports dependency-cruiser 18.9.0.                                                                                                                                      |
| Current-tree cruise | `depcruise --config .dependency-cruiser.cjs --output-type err packages` from repo root in the dev shell or CI PATH                                                     | Exit 0, no violations.                                                                                                                                                  |
| Rule coverage       | `depcruise --config .dependency-cruiser.cjs --output-type json packages` piped to `dependency-cruiser-ops` `scripts/rule-coverage.ts`                                  | Exit 0; TypeScript transpiler present; every rule has matches; unresolved imports owned by `no-unresolvable-import`.                                                    |
| Rule probes         | `probe-rule.ts --tool depcruise --dir <production source folder> --import <forbidden target> --expect <rule>` for the four boundary rules and `no-unresolvable-import` | Each probe exits 0 (rule fired red on the planted file); probe file deleted afterward.                                                                                  |
| Wired gate          | `pnpm gate:layers` on the clean tree, then with one temporary forbidden static import planted in a core `src` file                                                     | Clean run exits 0; planted run exits nonzero naming the boundary rule; removed file restores exit 0.                                                                    |
| Legacy removal      | `test ! -e tooling/package-layers && test ! -e package-layers.json`, workspace/lockfile check, and active-reference search outside `docs/plans/`                       | Both paths absent; no `tooling/*` workspace entry or importer; no active `tooling-package-layers`/`package-layers` reference; `pnpm install --frozen-lockfile` exits 0. |

## Definition of Done

- U1, U2, and U3 are complete in one pull request.
- Every rule in `.dependency-cruiser.cjs` has a passing probe; `rule-coverage.ts` exits 0 and reports matches for all five rules; the full cruise is green.
- `pnpm gate:layers` runs the flake-provided dependency-cruiser, passes on the clean tree, and fails with the named rule on a planted production violation.
- `check:local`, `check:ci`, and the CI `layers` lane reach dependency-cruiser through the existing `gate:layers` entry point; the `layers` lane installs its bin from the flake and covers the sandbox's userns setup.
- No npm dependency for dependency-cruiser is added; no new CI job, test suite, or committed probe script is added.
- The legacy tool, map, workspace entry, and lockfile importer are deleted; no active reference remains; no probe file, generated cache, or abandoned attempt code is left in the diff.
- No changeset is expected because no publishable package's build output changes.
