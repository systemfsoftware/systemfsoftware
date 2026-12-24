---
title: Move testing libraries to systemfsoftware/testing - Plan
type: refactor
date: 2026-12-20
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Move testing libraries to systemfsoftware/testing - Plan

**Target repos:** this document lives in `systemfsoftware` (the removal repo). Work spans two repositories:

- `systemfsoftware` — this repo; the moved packages are deleted here.
- `systemfsoftware/testing` — greenfield (exists, empty, public, default branch `main`); paths prefixed `new:` belong to it; all other paths are repo-relative to this repo.

---

## Goal Capsule

- **Objective:** The testing libraries version, gate and release from `systemfsoftware/testing`, and this monorepo's remaining packages still build, test and lint green against their published versions with no live copy of them left here.
- **Means:** Re-home the 13 testing packages under their existing relative paths in the new repo, publish the first release from it, then delete them here and resolve them from npm at the released versions (KTD1–KTD5).
- **Authority hierarchy:** user request and confirmed scope > root `AGENTS.md` > this plan; the new repo carries `repos/constitution`.
- **Stop conditions:** stop and surface a blocker if a moved package's suite cannot pass standalone in the new repo, if the npm registry rejects publication or trusted publishing for the new repo, or if the monorepo cannot resolve the released carets without workspace links.
- **Execution profile:** two repositories and two PR-shaped deliveries. PR1 bootstraps `systemfsoftware/testing` and lands its first npm release; PR2 is one PR in this monorepo removing the packages and pinning the released versions.
- **Tail ownership:** implementation owns verification in both repos, pushes `systemfsoftware/testing`'s initial tree (the repo is empty), and lands this repo's PR through its normal review gate.

---

## Product Contract

### Summary

Move the Vitest fork, shared test configs, spec harnesses, simulation kernel, conformance/differential/trace specs and the Alchemy test layer into `systemfsoftware/testing`. The new repo becomes a standalone pnpm workspace that builds, tests and publishes those packages to npm. This monorepo deletes them and consumes the published versions; its own toolchain packages keep publishing from here and are consumed by the new repo from npm.

### Problem Frame

The testing libraries are published packages that serve every systemfsoftware repository, yet they share this monorepo's workspace and release cycle. `systemfsoftware/testing` was created on 2026-12-21 (UTC) as the dedicated home. Extracting the family follows the existing `effect-schema-law` precedent: the new repo owns the packages, their suites and their release, and both repositories consume each other's published packages by version range.

### Requirements

**Extraction**

- R1. All 13 testing packages move to `systemfsoftware/testing` under their existing `packages/...` relative paths, keeping package names, current versions and public APIs: `@systemfsoftware/vitest`, `@systemfsoftware/vitest-conformance`, `@systemfsoftware/vitest-config`, `@systemfsoftware/stryker-config`, `@systemfsoftware/effect-gherkin-spec`, `@systemfsoftware/effect-spec-runtime`, `@systemfsoftware/effect-sim-kernel`, `@systemfsoftware/effect-sim-kernel-tests`, `@systemfsoftware/conformance-spec`, `@systemfsoftware/differential-spec`, `@systemfsoftware/trace-spec`, `@systemfsoftware/trace-taxonomy`, and `@systemfsoftware/alchemy-stack-layer`.
- R2. Moved sources and test suites are copied verbatim; deltas are limited to declared manifest metadata (repository/homepage/bugs), dependency specifiers, README repository links, and the new repo's root/CI scaffolding.
- R3. The two private packages (`@systemfsoftware/vitest-conformance`, `@systemfsoftware/effect-sim-kernel-tests`) move as private workspace members; their sources become public in the new repo (KD3).
- R4. `systemfsoftware/testing` is a standalone pnpm workspace: a clean clone installs, builds, typechecks, lints, runs type tests, API reports, attw and every moved test suite with no monorepo checkout present.
- R5. The new repo carries the standard systemfsoftware repository scaffold and gates: flake and dev shell, dprint, gritlint, commitlint, changesets, reusable CI/nix/release workflows pinned by commit, Mergify config, vendored `repos/constitution`, and AGENTS/README/CONTRIBUTING/CODING_STANDARDS/REVIEW/LICENSE files.

**Consumption and removal**

- R6. This monorepo contains no live copy of the 13 packages: package directories deleted, workspace globs dropped, package-layer map, README, CI checks, live scripts and lockfile updated.
- R7. Remaining packages in this monorepo resolve moved packages from npm by caret range, at the versions published by the new repo's first release; root scripts invoke `agent-scope` from the installed `@systemfsoftware/vitest-config` instead of a workspace path.
- R8. The new repo's packages resolve staying toolchain packages (`@systemfsoftware/tsconfig`, `@systemfsoftware/tsdown-config`, `@systemfsoftware/oxlint-config-recommended`, `@systemfsoftware/effect-cell-types`, `@systemfsoftware/arethetypeswrong-cli`) from npm at their current published versions; references among moved packages remain `workspace:^`.
- R9. Release intents follow their packages: the nine pending intent files that name only moved packages move to `new:/.changeset/`, and both repos carry patch intents for every publishable package whose packed manifest or build hash changes.
- R10. The monorepo's remaining gates stay green after removal: `pnpm check:local` and `pnpm check:ci` (including format, gritlint, package layers and tests), and its release tooling no longer sees intents for missing packages.
- R11. The trace-spec-dependent CI checks are re-homed rather than dropped: the planted-clock gritlint check targets a remaining package, and the Stryker local-mutation refusal check runs in the new repo's CI against a moved mutation package.
- R12. Historical records stay untouched in this repo: `docs/**`, `.changeset/ledger.yaml`, `.changeset/changelogs/**`.

### Key Decisions

- KD1. **Scope is the 13 testing packages; the oxlint rule family and build toolchain stay here.** `@systemfsoftware/oxlint-plugin-test-discipline` is wired into the recommended Oxlint preset chain and stays with it; `@systemfsoftware/effect-cell-types`, `-tsconfig` and `-tsdown-config` stay as core/build packages. (session-settled: user-approved — chosen over also moving the test-discipline oxlint plugin: it is an oxlint rule pack, not a testing library.) Governs R1.
- KD2. **`@systemfsoftware/trace-taxonomy` moves with `@systemfsoftware/trace-spec`.** They are one declaration/assertion pair; production code in consumers still imports the published taxonomy package. (session-settled: user-approved — chosen over leaving trace-taxonomy here: the two packages are documented and tested as a pair.) Governs R1.
- KD3. **Private packages move with their subjects into the public repo.** Their names stay private (unpublished); their sources become public. (session-settled: user-approved — chosen over leaving them behind: they are the conformance and behaviour suites for the moved runner and kernel.) Governs R3.
- KD4. **Cross-repo consumption is npm caret ranges in both directions.** Each repo updates to the other's published versions, matching the `effect-schema-law` extraction. (session-settled: user-approved — chosen over a publish-first or nix-tarball cross-link: caret ranges already work for every extracted repo and all pre-extraction versions are already on npm.) Governs R7, R8.

### Scope Boundaries

- **Out of scope:** behavior or API changes to any moved library; renaming packages or versions; rewriting moved tests; moving `@systemfsoftware/oxlint-plugin-test-discipline`, the Oxlint presets/plugins, `@systemfsoftware/effect-cell-types`, `@systemfsoftware/tsconfig`, or `@systemfsoftware/tsdown-config`; retiring this repo's now-unused Stryker wiring (root `stryker-js` devDependency, `stryker-from-flake` steps, flake `stryker` input).
- **Deferred to follow-up work:** retiring the monorepo's unused Stryker lint/CI wiring once no workspace package has a `mutation` script; any follow-up API changes to the moved libraries in their new repo.

### Success Criteria

- A clean clone of `systemfsoftware/testing` passes `pnpm check:local` with no monorepo checkout.
- This monorepo passes `pnpm check:local` after deletion, with the moved packages resolved from npm at the versions released by the new repo.
- No live reference to a moved package directory remains in this repo's manifests, workspace config, layer map, live CI checks, or README package tables.

### Sources

- Extraction precedent: commit `6c35900b7` (PR #1247, effect-schema-law) and the `systemfsoftware/effect-schema-law` repository layout, flake, CI and release workflows.
- Published versions checked 2026-12-20: every public moved package's current workspace version is already the latest on npm; however `@systemfsoftware/vitest-config@0.2.4` predates the pending `--instead` change the root scripts rely on, so the new repo's first release must publish before this monorepo pins carets.
- Release flow: this repo's `.github/workflows/release.yml` calls the shared release workflow with `npm-publish: true` (the README/AGENTS prose saying nothing publishes to npm is stale); `systemfsoftware/effect-schema-law` consumes and publishes through the same workflows.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Preserve each package's monorepo-relative path under `packages/` in the new repo.** Paths like `packages/gherkin/effect-gherkin-spec/...`, `packages/runner/vitest/...`, `packages/sim/...` and `packages/trace/...` are baked into failure-record fixtures and `PLATFORM_PORTS` exemptions in published packages; keeping the layout leaves those strings, README relative links and `repository.directory` valid. Rejected flattening every package to `packages/<name>`: it would force test-fixture and published-lint-path rewrites for no gain.
- KTD2. **Mirror the `effect-schema-law` repo scaffold.** Root files: `package.json` (name `testing`, private), `pnpm-workspace.yaml`, `turbo.json` (drop the `$TURBO_ROOT$/packages/toolchain/tsconfig/...` inputs that exist only in this monorepo), `release.jsonc`, `pnpm-lock.yaml`, `flake.nix`/`flake.lock`, `gritlint.json` (packs `cell-architecture`, `source-resolution`, `typecheck-build-mode`, `npm-provenance` with `repositoryUrl` for `systemfsoftware/testing`), `dprint.json`, `commitlint.config.ts`, `bin/gritlint`, `repos/constitution`, `subtrees.toml`, root docs and `.changeset/`. The new repo omits `tooling/package-layers` and checks-lane.
- KTD3. **New repo dependencies: staying toolchain from npm, moved packages workspace-linked.** Rewrite references to staying packages as carets at current published versions (`@systemfsoftware/tsconfig` `^2.3.2`, `-tsdown-config` `^0.2.4`, `-oxlint-config-recommended` `^10.0.2`, `-effect-cell-types` `^12.2.7`; `@systemfsoftware/arethetypeswrong-cli` stays catalog). Keep references among the 13 as `workspace:^`/`workspace:*`. Carry only the catalogs, allowBuilds, overrides and `minimumReleaseAge` entries the moved manifests and root tooling use.
- KTD4. **New repo build/release plumbing has Stryker available.** Flake inputs: `core` (`systemfsoftware/systemfsoftware` pinned at the current `origin/main` full commit, for nixpkgs), `pnpm-release-management`, `dprint`, `gritlint`, `stryker-js-effect`; dev shell provides nodejs_26, pnpm_12, dprint, gritlint, Stryker, and links `.stryker` at repo root (the two mutation packages' `link:../../../.stryker/@systemfsoftware/stryker-js` devDependency and `stryker.config.ts` need it). Release workflow calls `pnpm-release-management/.github/workflows/release.yml` with `npm-publish: true`; CI/nix workflows call pinned `reusable-ci.yml`/`reusable-nix.yml` from `systemfsoftware/systemfsoftware`.
- KTD5. **First release precedes monorepo caret pins.** The new repo's first push to `main` triggers its release workflow; merging its version-packages PR publishes bumped versions (carrying the nine moved intents, so `@systemfsoftware/vitest-config` gains the `--instead` flag). This monorepo's PR then pins those released versions in carets; pinning the currently published versions (e.g. `vitest-config@0.2.4`) would break root `agent-scope --instead` calls and drop other pending fixes.
- KTD6. **Changeset intents move with their packages.** Move the nine pending intent files for moved packages — `agent-scope-turbo-command.md`, `agent-since-last-run.md`, `calm-fields-tidy.md`, `clever-houses-rule.md`, `differential-spec-schema-extraction.md`, `kernel-default-scheduler.md`, `smart-pots-learn.md`, `trace-spec-schema-extraction.md` and `vitest-clock-state.md` — from `.changeset/` into `new:/.changeset/`; together they cover the ten public moved packages (`vitest-config`, `differential-spec`, `alchemy-stack-layer`, `effect-spec-runtime`, `trace-spec`, `vitest`, `conformance-spec`, `effect-gherkin-spec`, `trace-taxonomy`, `effect-sim-kernel`). Add patch intents in the new repo for the two public moved packages whose relocation manifests also change: `@systemfsoftware/effect-sim-kernel` and `@systemfsoftware/stryker-config`. Add patch intents in this monorepo for the 10 remaining publishable packages whose manifests change: `effect-cell-types`, the five oxlint plugins, the three oxlint presets that dev-depend on vitest-config, and `tsdown-config`.
- KTD7. **CI checks that name moved paths are re-homed.** In `.github/actions/checks-lane/action.yml`, repoint the planted-clock gritlint check to a remaining package source file and remove the trace-spec filter step; carry the same "Stryker refuses a local mutation run" assertion into the new repo's CI fast command against `@systemfsoftware/trace-spec`.
- KTD8. **Dependency-cruiser keeps the resolvable-import rule.** The repository's dependency-cruiser config replaced `package-layers.json`; keep `no-unresolvable-import` and remove only the core/harness/spec-trace cross-layer rules whose harness and spec-trace packages moved out, leaving no cross-layer target among the remaining core packages.
- KTD9. **No behavior changes and no new tests.** Suites travel verbatim; verification is diff equivalence plus both repos' gates.

### High-Level Technical Design

```mermaid
flowchart TB
  subgraph mono["systemfsoftware/systemfsoftware"]
    core_contract["effect-cell-types"]
    lint["oxlint plugins/presets"]
    build["tsconfig, tsdown-config"]
  end
  npm["npm registry"]
  subgraph testing["systemfsoftware/testing"]
    runner["vitest, vitest-conformance, vitest-config, stryker-config"]
    specs["effect-gherkin-spec, effect-spec-runtime, effect-sim-kernel, effect-sim-kernel-tests, conformance-spec, differential-spec, trace-spec, trace-taxonomy"]
    layer["alchemy-stack-layer"]
  end
  build -->|"publish"| npm
  core_contract -->|"publish"| npm
  lint -->|"publish"| npm
  npm -->|"caret dependency"| testing
  runner -->|"publish"| npm
  specs -->|"publish"| npm
  layer -->|"publish"| npm
  npm -->|"caret dependency"| mono
```

### Risks & Dependencies

- Cross-repo release ordering: a moved-library change now needs a new-repo publish before this monorepo can adopt it, and a toolchain change here needs this repo's publish before the new repo adopts it. Both repos track versions as carets.
- Pending unreleased changes (six `.changeset` intents) must travel with the packages; dropping them would publish stale behavior, and leaving them here would make the release tool refuse missing packages.
- Trusted publishing for the new repo is an account-level prerequisite; if npm rejects the first publish, the monorepo PR cannot pin released carets.
- `checks-lane`'s static-lane fixture and the published `PLATFORM_PORTS` list assume the relative package paths stay stable (KTD1).

---

## Implementation Units

### PR1: Create `systemfsoftware/testing` and publish its first release

### U1. Bootstrap the testing repository scaffold

- **Goal:** `new:` is a self-describing standalone workspace with the org's gates and no dependency on a local monorepo checkout.
- **Requirements:** R4, R5, R8
- **Dependencies:** none
- **Files:** `new:/package.json`, `new:/pnpm-workspace.yaml`, `new:/turbo.json`, `new:/release.jsonc`, `new:/flake.nix`, `new:/flake.lock`, `new:/gritlint.json`, `new:/dprint.json`, `new:/commitlint.config.ts`, `new:/bin/gritlint`, `new:/repos/constitution/**`, `new:/subtrees.toml`, `new:/AGENTS.md`, `new:/CODING_STANDARDS.md`, `new:/REVIEW.md`, `new:/CONTRIBUTING.md`, `new:/README.md`, `new:/LICENSE`, `new:/.gitignore`, `new:/.fdignore`, `new:/.rgignore`, `new:/pnpm-lock.yaml` (generated).
- **Approach:** Copy the corresponding root files from `systemfsoftware/effect-schema-law` as the template. Root scripts: build/typecheck/test/lint/api:check/attw/format/format:check, `lint:conventions`, `check:static`, `check:ci`, `check:local` (the `effect-schema-law` scripts), and `prepare`. Root devDependencies per that template (`@commitlint/*`, `@effect/tsgo`, `oxlint`, `oxlint-tsgolint`, `tstyche-typescript`, `turbo`, `typescript`). `pnpm-workspace.yaml` includes `packages/*`, `packages/gherkin/*`, `packages/runner/*`, `packages/sim/*`, `packages/toolchain/*`, `packages/trace/*` plus the catalogs/allowBuilds/overrides/minimumReleaseAge moved manifests need. `flake.nix` outputs the workspace packages via `pnpm-release-management.lib.mkPnpmWorkspacePackages`, dev shell with nodejs_26/pnpm_12/dprint/gritlint/stryker and the `.stryker` symlink hook (KTD4). `gritlint.json` sets `npm-provenance.repositoryUrl` to `git+https://github.com/systemfsoftware/testing.git`. README lists the packages and links their directories.
- **Patterns to follow:** `systemfsoftware/effect-schema-law` root files (`package.json`, `flake.nix`, `gritlint.json`, `.github/workflows/*`, `.mergify.yml`), and this repo's root scripts for command names.
- **Test scenarios:** `Test expectation: none -- scaffolding/config; proven by clean install and the new repo gate commands.`
- **Verification:** `pnpm install` resolves in `new:` with no monorepo path on disk; `pnpm check:local` scripts are wired; `gritlint` and `dprint` run.

### U2. Move the 13 packages and adapt manifests

- **Goal:** the moved packages live in `new:` under their current relative paths with unchanged source, suites and behavior, and resolve their staying toolchain from npm.
- **Requirements:** R1, R2, R3, R8, R9
- **Dependencies:** U1
- **Files:** `new:/packages/gherkin/effect-gherkin-spec/**`, `new:/packages/runner/vitest/**`, `new:/packages/runner/vitest-conformance/**`, `new:/packages/sim/effect-sim-kernel/**`, `new:/packages/sim/effect-sim-kernel-tests/**`, `new:/packages/sim/conformance-spec/**`, `new:/packages/sim/differential-spec/**`, `new:/packages/trace/trace-spec/**`, `new:/packages/trace/trace-taxonomy/**`, `new:/packages/toolchain/vitest-config/**`, `new:/packages/toolchain/stryker-config/**`, `new:/packages/effect-spec-runtime/**`, `new:/packages/alchemy-stack-layer/**`, `new:/.changeset/{agent-scope-turbo-command,agent-since-last-run,calm-fields-tidy,clever-houses-rule,differential-spec-schema-extraction,smart-pots-learn,trace-spec-schema-extraction}.md`, `new:/.changeset/{effect-sim-kernel-move,stryker-config-move}.md` (new).
- **Approach:**
  1. Copy every file of the 13 package directories verbatim (file modes preserved).
  2. Per-manifest adaptations only: rewrite `repository.url`, `homepage` and `bugs` to `systemfsoftware/testing`; keep `repository.directory` (paths unchanged, KTD1); rewrite specifiers for staying packages from `workspace:`/`catalog:` to carets at current published versions per KTD3; keep `workspace:` references among moved packages; leave `catalog:` references that resolve from the new repo's own catalogs.
  3. Adapt README links that point at `systemfsoftware/systemfsoftware` issues/license to the testing repo; leave relative cross-package links unchanged.
  4. Move the nine pending intent files from this repo's `.changeset/` into `new:/.changeset/` unchanged; add patch intents for `@systemfsoftware/effect-sim-kernel` and `@systemfsoftware/stryker-config` stating repository/package relocation with no API change (KTD6).
  5. Verify `diff -r` between each monorepo package directory and its new path shows only the declared manifest/README deltas.
- **Patterns to follow:** the `effect-schema-law` extraction's adapted manifests (`@systemfsoftware/tsconfig`/`tsdown-config`/`vitest-config` carets) and README rewrite.
- **Test scenarios:** `Test expectation: none -- relocation; proven by diff and the new repo's full test gate, which runs the moved suites unmodified.`
- **Verification:** no manifest references a `catalog:`/`workspace:` specifier for a staying monorepo package; `pnpm install --frozen-lockfile` succeeds after lock regeneration; `pnpm check:local` passes in `new:`; the moved package tests all execute.

### U3. Wire CI, nix and release for the new repo

- **Goal:** `new:` is gated on every push/PR and publishes through the org's release workflow.
- **Requirements:** R4, R5, R11
- **Dependencies:** U2
- **Files:** `new:/.github/workflows/ci.yml`, `new:/.github/workflows/nix.yml`, `new:/.github/workflows/release.yml`, `new:/.github/dependabot.yml`, `new:/.mergify.yml`
- **Approach:** Mirror `effect-schema-law`'s workflows with `uses:` pinned at the current `systemfsoftware/systemfsoftware` `origin/main` full commit: `ci.yml` calls `reusable-ci.yml` with `commitlint: true`, `changeset: true`, a fast command (dprint, gritlint, `turbo run --affected build lint typecheck test:types api:check attw`) plus the Stryker local-mutation refusal assertion against `@systemfsoftware/trace-spec` (KTD7), and `full: pnpm check:ci`; `nix.yml` calls `reusable-nix.yml`; `release.yml` calls `pnpm-release-management/.github/workflows/release.yml` with `ci-workflow: ci.yml`, `npm-publish: true`, plus the non-main noop job. `.mergify.yml` extends `.github` with the subtree/default queues from `effect-schema-law`. Since the repo is empty, push the initial tree to `main` (its full CI runs there), then merge the version-packages PR the release workflow opens so the first release publishes to npm.
- **Patterns to follow:** `systemfsoftware/effect-schema-law/.github/workflows/{ci,nix,release}.yml` and `.mergify.yml`.
- **Test scenarios:** `Test expectation: none -- CI/release scaffolding; proven by a green main run and a published version set.`
- **Verification:** CI's full run passes on `main`; the release workflow's version PR publishes every publishable moved package (private packages skipped) and the Stryker refusal assertion passes; npm shows the new versions; a fresh clone with no monorepo checkout passes `pnpm check:local`.

### PR2: Remove the testing packages from this monorepo

**Waits on:** PR1 merged and its first release published to npm — this PR pins carets to those released versions (KTD5).

### U4. Delete the moved packages and switch consumers to npm

- **Goal:** this monorepo builds and tests with the 13 packages gone from its workspace and resolved from npm at PR1's released versions.
- **Requirements:** R6, R7, R8
- **Dependencies:** U3 (published versions exist)
- **Files:** `packages/gherkin/**` (delete), `packages/runner/**` (delete), `packages/sim/**` (delete), `packages/trace/**` (delete), `packages/effect-spec-runtime/**` (delete), `packages/alchemy-stack-layer/**` (delete), `packages/toolchain/vitest-config/**` (delete), `packages/toolchain/stryker-config/**` (delete), `pnpm-workspace.yaml`, `package.json`, `packages/effect-cell-types/package.json`, `packages/oxlint-plugin/*/package.json`, `packages/oxlint-presets/*/package.json`, `packages/toolchain/tsdown-config/package.json`, `tooling/package-layers/package.json`, `pnpm-lock.yaml` (regenerated).
- **Approach:**
  1. Delete the 13 package directories; drop the `packages/gherkin/*`, `packages/runner/*`, `packages/sim/*`, `packages/trace/*` workspace globs; remove the `@systemfsoftware/vitest-config: workspace:^` catalog entry from `pnpm-workspace.yaml`; keep `packages/*` and `packages/toolchain/*` for the remaining packages.
  2. Replace every remaining consumer's `workspace:`/`workspace:*` specifier for a moved package with a caret pinned to the version PR1 published. Consumers are `effect-cell-types` (`conformance-spec`, `effect-gherkin-spec`, `effect-spec-runtime`, `vitest`, `vitest-config`), the five oxlint plugins and three oxlint presets (`vitest-config`), `tsdown-config` (`vitest-config`) and `tooling/package-layers` (`effect-gherkin-spec`, `vitest`, `vitest-config`).
  3. Root `package.json`: add `@systemfsoftware/vitest-config` (caret to PR1's version) to devDependencies and change the `agent-scope` script to invoke its `agent-scope` bin instead of `packages/toolchain/vitest-config/lib/agent-scope-cli.js`.
  4. Regenerate `pnpm-lock.yaml`; confirm no remaining manifest has a workspace/catalog edge to a moved package.
- **Patterns to follow:** PR #1247's cutover (`effect-cell-types` consuming `effect-schema-vite` by caret and the lockfile resolved from npm).
- **Test scenarios:** `Test expectation: none -- dependency cutover; proven by install, gates and lockfile inspection.`
- **Verification:** `pnpm install --frozen-lockfile` resolves every moved package to an npm tarball at PR1's released version; `pnpm --filter <consumer> build/typecheck/test` green for `effect-cell-types`, `tooling/package-layers`, the oxlint packages and `tsdown-config`; root `pnpm -s agent-scope refuse-gate ... --instead ...` runs.

### U5. Amend gates, CI, docs and changesets; prove the cutover

- **Goal:** no live reference to a moved package remains; both repos' gates and release tooling are green.
- **Requirements:** R6, R9, R10, R11, R12
- **Dependencies:** U4
- **Files:** `.dependency-cruiser.cjs`, `.github/actions/checks-lane/action.yml`, `README.md`, `.changeset/` (nine intents removed — moved in U2; ten new intents added), `scripts/tools/bench-mutation.mjs` (drop the moved package from `BENCH_SET`).
- **Approach:**
  1. Update `.dependency-cruiser.cjs` per KTD8: keep `no-unresolvable-import` and remove rules whose harness and spec-trace packages moved out.
  2. In `.github/actions/checks-lane/action.yml`: repoint the planted-clock gritlint check to `packages/effect-cell-types/src/planted-clock.service.ts` and update its expected finding location to that same path; remove the trace-spec mutation-refusal step (KTD7); leave shared actions and other lanes alone.
  3. Update `README.md`: remove the "Specs and simulation" section and the moved rows from "Test and build tooling"; add a `testing` row to the "In their own repositories" table naming the 13 packages.
  4. Add patch intents for the ten remaining publishable packages whose manifests change (KTD6), noting the npm resolution and no API change.
  5. Drop `@systemfsoftware/trace-spec` from `scripts/tools/bench-mutation.mjs`'s `BENCH_SET`.
  6. Do not modify `docs/**`, `.changeset/ledger.yaml`, `.changeset/changelogs/**` (R12).
- **Patterns to follow:** PR #1247's README own-repositories row, layer-map move to `extracted`, and changeset intents for republished consumers.
- **Test scenarios:** `Test expectation: none -- gate/doc/config amendments; proven by the repository gate matrix and a live-reference scan.`
- **Verification:** `pnpm check:local` and `pnpm check:ci` pass; `pnpm gate:layers` passes; `./bin/gritlint check` passes; a live-reference scan (excluding `docs/`, `.changeset/ledger.yaml`, `.changeset/changelogs/`, `repos/`) finds no moved package path or name; the changeset check on the PR passes.

---

## Verification Contract

| Repo   | Gate                | Command                                                                 | Proves                                                                                          |
| ------ | ------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `new:` | Install             | `nix develop --command pnpm install --frozen-lockfile`                  | standalone dependency graph resolves (R4, R8)                                                   |
| `new:` | Local gate          | `nix develop --command pnpm check:local`                                | dprint, gritlint, build, lint, typecheck, test:types, api:check, attw and all moved suites (R4) |
| `new:` | Full CI gate        | `pnpm check:ci` on `main`                                               | main/queue gate and mutation refusal check (R4, R5, R11)                                        |
| `new:` | Clean clone         | repeat install + `check:local` from a fresh clone with no monorepo path | R4 standalone criterion                                                                         |
| `new:` | Release             | merge release version PR, check npm versions                            | R4, R9, KTD5                                                                                    |
| here   | Install             | `pnpm install --frozen-lockfile`                                        | lockfile resolves from npm; no workspace links remain (R7)                                      |
| here   | Local gate          | `pnpm check:local`                                                      | format, gritlint, layers and all remaining package gates (R10)                                  |
| here   | CI gate             | `pnpm check:ci`                                                         | static + test gates as CI runs them (R10)                                                       |
| here   | Layers              | `pnpm gate:layers`                                                      | layer map matches remaining manifests (R10)                                                     |
| here   | Live-reference scan | grep excluding historical paths                                         | R6, R12                                                                                         |
| here   | Changeset check     | reusable CI changeset step                                              | no intent names a missing package (R9, R10)                                                     |

## Definition of Done

**Global**

- Both repos verified against every R, this session, on the final trees.
- `systemfsoftware/testing`'s first release published; this monorepo PR pins the released versions.
- Cleanup: no scratch copies, no leftover temporary files; the monorepo holds no moved package files and no stale live references.

**Per unit**

- U1: clean install resolves; scaffold matches the `effect-schema-law` template with no monorepo-only tooling.
- U2: package-diff proof is clean outside declared deltas; manifest specifiers contain no staying-package `workspace:`/`catalog:` references; nine pending intents plus the relocation intents are in the new repo.
- U3: main CI full run is green; release publishes all 11 public packages; private packages are not published.
- U4: all 13 directories deleted; lockfile has no workspace link for a moved package; root `agent-scope` runs from the installed bin; remaining packages' gates green.
- U5: dependency-cruiser keeps `no-unresolvable-import` and drops the vacuous cross-layer rules; checks-lane has no trace-spec path; README tables updated; ten intents added; gate matrix green; historical files untouched.
