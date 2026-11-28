---
title: Node line coverage for packages that touch the Node runtime - Plan
type: ci
date: 2026-11-28
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Node line coverage for packages that touch the Node runtime - Plan

## Goal Capsule

- **Objective:** A consumer who installs a published systemfsoftware package on a Node line its `engines.node` admits (today 22, 24 and 26) gets code that was tested on that line before it merged (in a repository with a merge queue; elsewhere on the default branch right after, as R1 scopes it). A package with no `engines.node` makes no claim about any line beyond the dev shell's: it is host-neutral by the third Key Decision, and nothing here reports it as verified on other lines.
- **Means:** a lint rule makes every package that uses the Node runtime directly declare `engines.node` (KTD1). The shared workflows read that field to choose which packages' tests run on the extra lines, in the merge queue and on the default branch (KTD3, KTD4).
- **Authority:** the owner's requirements (R1–R8) come first, then the standing law in `AGENTS.md` and `repos/constitution/`, then this plan's KTDs. Where the code contradicts the brief, the code is the fact.
- **Execution profile:** one PR in systemfsoftware (U1–U5), then one PR per caller repository (U6). The rule change and the workflow changes each land in their own commit, apart from the work they grade (AGENTS.md, Surface Classes).
- **Prerequisite, delivered separately:** the fix that exports `NODE_RUNTIME_VERSION` inside `reusable-ci.yml`'s `nix develop` command is its own PR, outside this plan. Every line result here assumes the turbo hash carries the Node release.
- **Stop conditions:**
  - Stop if the U1 rule cannot see the `Reflect.get(globalThis, 'process')` read in `effect-sim-kernel`. That read is the #1071 incident, so missing it means missing the failure this work exists for.
  - Stop if a line's Node cannot be put on `PATH` inside the caller's dev shell without changing the caller's flake.
- **Who finishes:** the implementer delivers each PR through its repository's Mergify queue (REPO-D1, OPS-8). The plan ships in the systemfsoftware PR, because `ci.yml`'s `plan-only` job refuses a PR that changes only `docs/plans/`.

---

## Product Contract

### Summary

The one Node runtime promise a package makes is its `engines.node`. A lint rule makes it mandatory for code that uses the Node runtime directly, and forbids that code everywhere else. The shared workflows read the field and run those packages' tests on each non-EOL line it admits. This happens on queue drafts and on the default branch, never on pull requests. Packages written against Effect platform abstractions declare no engines and stay on the dev shell's single line.

### Problem Frame

Incident #1071 (commit 988edc094b): Node 26 stopped listing pending file requests in `process.getActiveResourcesInfo()`, so `effect-sim-kernel` reported false deadlocks. Main stayed green only because turbo replayed Node 24 results. The fix kept the Node 24 path working. Someone checked it once by hand on 26.13.0 and 24.19.0, and nothing in CI runs any package on a line other than the dev shell's.

The owner wants published packages to support every non-EOL line. Matrixing everything is on the backlog, and only code that really reaches Node, rather than going through Effect platform, is to be matrixed. Two facts from the code shape the design:

- The current Node ban covers imports only. It lives in `oxlint-plugin-effect-platform` (`src/index.ts:39-74`), applies only to `**/src/**` and test files, and only the `recommended` preset carries it (`oxlint-config-recommended/src/index.ts:5,275`). So it did not see the incident package reach `process` through `Reflect.get(globalThis, 'process')` (`packages/sim/effect-sim-kernel/src/internal/hostResources.ts:35-38`). It does not cover shipped code outside `src/`, such as `packages/toolchain/vitest-config/lib/base.js` and `packages/toolchain/stryker-config/lib/base.js`. Packages on the `dmmf` and `rule-authoring` presets import `fs`, `path` and `child_process` with no rule firing.
- No package in this repository declares `engines` today.
- The effect-platform plugin's recommended rules reach only the `recommended` preset, and only `**/src/**` there (`oxlint-config-recommended/src/index.ts:170,273`). `oxlint-config-dmmf`, `oxlint-config-cell-architecture` and `oxlint-config-rule-authoring` do not load the plugin. Eleven packages lint with `rule-authoring`, including `oxlint-plugin-effect-platform` itself, and `stryker-config`, `tsdown-config`, `vitest-config` and `tsconfig` have no oxlint config or `lint` script at all.
- `oxlint-plugin-effect-platform` devDepends on `oxlint-config-rule-authoring`, `tsdown-config` and `vitest-config` (its `package.json`). Giving any of those a dependency on the plugin would form a workspace dependency cycle.
- `oxlint-config-cell-architecture`, `oxlint-config-dmmf`, `vitest-config` and `stryker-config` have no `test` script, so `turbo run test --filter=<pkg>` runs nothing for them.

### Requirements

**Line promise**

- R1. Each published package that declares `engines.node` runs its tests on every non-EOL line the range admits. This happens before it merges (in repositories with a Mergify queue) and again on the default branch.
- R2. The non-EOL line set is 22, 24 and 26 today. It is kept in one place, so dropping or adding a line is one edit.
- R3. A package that cannot support a line narrows `engines.node` with a changeset, and from then on its tests skip that line.

**Selection**

- R4. A package declares `engines.node` exactly when its shipped non-test code uses the Node runtime directly. That means a Node built-in import or a raw Node global (KTD1). A package that only depends on `@effect/platform-node`, or on another package that declares engines, is not selected for that reason. _(see Key Decisions)_
- R5. `engines.node` never propagates. A package is tested on extra lines only when its own `package.json` declares the field. That includes private test packages such as `effect-sim-kernel-tests`, which holds the #1071 regression tests and declares engines explicitly. The U1 rule enforces that declaration, because a private package ships nothing and its test files are its code (KTD1). No package in this repository needs inheritance over runtime dependencies.

**Cost and adoption**

- R6. A pull request gains no test minutes and no extra jobs beyond the gate.
- R7. A caller opts in with one input on the reusable workflow and keeps its existing Mergify check names.
- R8. Rollout reaches every caller of `reusable-ci.yml` that has a package declaring `engines.node`.

### Key Decisions

- **Matrix only code that reaches the Node runtime itself.** (session-settled: user-directed — chosen over matrixing every package or task: matrix only what uses Node globals instead of Effect platform) Governs R4, R5, R6.
- **Matrix coverage is backlog work.** (session-settled: user-directed — chosen over doing matrix testing now: "Lets backlog that") Governs R8's pace.
- **Host-neutral packages declare no `engines`.** This keeps `docs/solutions/architecture-patterns/engine-package-not-host-package.md`. Governs R4.

### Success Criteria

- On a queue draft, a planted test in an engines-declaring package that passes only on the dev shell's line fails both other lines. The same plant in a package with no engines changes nothing.
- A rerun with no source changes reports each line's tests as cached for that line only.

### Scope Boundaries

- Lint, typecheck, build-only tasks, `attw`, `api:check`, browser engine suites and apps are not matrixed. Builds run on a line only when a matrixed test depends on them.
- Effect's own CI matrix is not vendored. Coverage of `@effect/platform-node` on each line is left to Effect (`repos/effect/.github/workflows/check.yml:146-180`; the package declares `>=22.19.0` in `repos/effect/packages/platform/node/package.json`).
- `repos/` is not touched.
- Considered and not built: a check of each package's engines against its lockfile dependency closure.
  - Why not: there is no range-subset solver in the standard semver tooling, and routine patch-floor bumps in dependencies would turn pull requests red with no consumer-visible change.
  - Evidence that would change the call: a consumer install failing on a line the package claims.
- Considered and not built: a separate Deno source scanner or flake tool. The lint rule already parses every file, and a second classifier would be a duplicate check (pack: check-hygiene, ci-never-grades-the-repository-itself.md).
- Considered and not built: propagating engines over any edge, including runtime dependencies. Every package devDepends on `vitest-config` and `tsdown-config`, which will declare engines, so propagation over all edges would select the whole workspace.
  - Runtime dependencies only was also weighed and not built. The owner's first Key Decision and R4 select a package only for its own direct Node use; one that only depends on an engines-declaring package is "not selected for that reason". A facade's Node-touching code lives in that dependency, which runs its tests on every line it admits, and the dependency's `engines.node` reaches the consumer's package manager at install.

#### Deferred to Follow-Up Work

- Line coverage on public callers whose tests need KVM or microVMs, which GitHub-hosted runners may not provide.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **One rule, `node-runtime-needs-engines`, in `oxlint-plugin-effect-platform`, decides the field.**
  - It reports a Node built-in module reference (prefixed or bare), or a raw Node global, in a package whose nearest `package.json` declares no `engines.node`.
  - Module references: `import` declarations, `import()` with a static specifier, and `export … from`.
  - Raw globals: unbound references to `process`, `Buffer`, `__dirname`, `__filename`, `require`, `module`, `exports`, `setImmediate`, `clearImmediate` and `global`. Also a Node global named through `globalThis` or `global` by a static key: dot access, a string or expression-free template key in brackets, destructuring (`const { process } = globalThis`), or a call that passes `globalThis`/`global` and a static Node-global name (`Reflect.get`, `Reflect.getOwnPropertyDescriptor`, `Object.getOwnPropertyDescriptor`). And `import.meta.dirname`, `import.meta.filename` and `import.meta.resolve`.
  - It applies to every non-test file of the package, including `lib/` and `bin/`. The rule itself skips test files, using the presets' existing test-file patterns, except in a package whose `package.json` has `"private": true`: such a package ships nothing, so its test and fixture files are its code. That makes `effect-sim-kernel-tests` declare engines without a naming convention.
  - Reach. For callers, it goes in the top-level `rules` of `oxlint-config-dmmf` and `oxlint-config-cell-architecture`, applied to all files, so `recommended` inherits it through `extends`. Neither preset is a dependency of the plugin, so there is no cycle. In this repository, a root oxlint config that loads only this rule runs over `packages/**` in the existing lint chain. That reaches the `rule-authoring` packages and the toolchain packages that have no lint, which cannot depend on the plugin without a cycle (Problem Frame). Packages on `dmmf` and `recommended` are reported twice for one fix. That is accepted, because the alternative is a list of packages the root pass skips.
  - The rule resolves the package's nearest `package.json` and fails closed: a missing or empty `engines.node` counts as undeclared, and a value outside the KTD2 grammar is reported as malformed.
  - The opt-out is declaring `engines.node`. That declaration is the consumer-visible promise and the matrix selector, so it is not a silencing switch (pack: check-hygiene, a-lint-rule-enforces-a-decision-it-never-makes-one.md).
  - `noNodeBuiltinImports` is unchanged. It keeps banning Node imports in `recommended` packages' `src/` whether or not they declare engines, so this work loosens no existing gate. Its double report alongside this rule on a package with no engines is accepted.
- KTD2. **`engines.node` uses one restricted grammar, and anything else fails closed.**
  - The grammar: alternatives joined by `||`, each `^M.m.p` or `>=M.m.p`.
  - Lines are chosen by major: `^M` admits line M, and `>=M` admits every line at or above M.
  - The patch floor is compared. When the line's `node --version` is below the `M.m.p` floor of the clause that admits it, the line job fails and names the package, the floor and the runner version. Node ignores `engines` at runtime, so nothing else would catch it.
  - A value that does not parse makes the selector exit non-zero and name the package. The U1 rule runs the same grammar check, so a malformed range fails lint locally and on the pull request in every repository on the preset, not only in the queue.
  - This keeps the selector a few lines with no semver dependency, and the grammar already expresses every range the plan needs (`^22.22.2 || ^24.15.0 || >=26.0.0`).
- KTD3. **Selection is a small inline script in one composite action, `.github/actions/node-lines`, shared by both workflows.**
  - The action holds the non-EOL line list, the only copy (R2). A one-step `lines` job runs it in list mode on queue drafts and the default branch, and both workflows' line matrices read `fromJSON(needs.lines.outputs.lines)`.
  - In select mode it takes one line and reads the workspace's `package.json` files.
  - It selects exactly the packages whose own `package.json` declares `engines.node` admitting that line (R4, R5).
  - It fails closed when a selected package has no `test` script, so a line job cannot pass by running nothing.
  - It prints the turbo filters for that line.
  - It takes a `suite-line` input: the major the suite job already ran on. A line job whose line equals it, or that selects nothing, exits green before installing or provisioning the line's Node. The skip never comes from the job's own `node --version`, which would match its own line.
- KTD4. **`reusable-ci.yml` keeps `check` as the name Mergify waits on, and `check` becomes a gate.** The existing job is renamed. Line jobs over the `lines` output, with `strategy.fail-fast: false` so one line's failure does not cancel the others, run beside it on queue drafts and on the default branch only (`github.ref == format('refs/heads/{0}', github.event.repository.default_branch)`). A small `check` job passes only when the suite passed and every line job passed or was skipped. Callers already name `checks / check` in `.mergify.yml` (read in effect-memfs), so no caller edits Mergify (R7).
- KTD5. **The line's Node comes from the caller's locked nixpkgs.** Before entering the dev shell, the line job resolves `LINE_NODE_BIN="$(nix build --no-link --print-out-paths --inputs-from . nixpkgs#nodejs_<line>)/bin"`. Everything else happens inside the one `nix develop --command` script, because `nix develop` puts the dev shell's `bin` ahead of any `PATH` or `$GITHUB_PATH` set outside it:
  1. Read the dev shell's `node --version` and pass its major to the action as `suite-line`. Exit green on a skip, before installing.
  2. Install with the dev shell's Node.
  3. `export PATH="$LINE_NODE_BIN:$PATH"`, then export `NODE_RUNTIME_VERSION="$(node --version)"`. This replaces #1119's value, which was read from the dev shell's Node.
  4. Fail unless `NODE_RUNTIME_VERSION` starts with `v<line>.`, then apply the KTD2 floor check, then run the test command.

  A line job can therefore never run or save a cache entry on the dev shell's Node under another line's key.
  - pnpm is unaffected: nixpkgs' `pnpm_12` (12.9.0) is a standalone ELF executable.
  - Measured on this repository's lock: 22.23.5, 24.22.2 and 26.13.1.
- KTD6. **systemfsoftware's own `reusable-checks.yml` gets the same line jobs.** They use `install-deps` with its existing `node-version` input (`.github/actions/install-deps/action.yml:13-24`), which exports `NODE_RUNTIME_VERSION` through `setup-node-runtime`. This repository's suite runs on `setup-node-runtime`'s default line through `install-deps`, not on a Nix dev shell (`setup-node-runtime/action.yml:24`, `checks-lane/action.yml:40`). So this workflow's `lines` job also runs `setup-node-runtime` with no `node-version` and outputs the major of its `node --version` as `suite-line`. The line jobs pass that output and run the selector before `install-deps`. The default stays written only in `setup-node-runtime`. Its gate job gains the `lines` job and the line jobs in `needs`, and the line matrix sets `fail-fast: false`.
- KTD7. **Each line has its own turbo cache key, saved only on the default branch:** `turbo-<os>-node<line>-<sha>`, restored by prefix. `NODE_RUNTIME_VERSION` in the task hash is what makes a replay correct. The separate key only stops two lines' saves from evicting each other.
- KTD8. **Line jobs are a merge gate in queue repositories.** Repositories without a queue get them on the default branch only, and that is accepted. Pull requests never run them (R6).
- KTD9. **Changeset class for engines:**
  - The first declaration takes a patch when it drops no non-EOL line.
  - A later change that drops a non-EOL line takes a minor on a 0.x package and a major on 1.0 and above.

### High-Level Technical Design

The flow on a queue draft or a default-branch push, once a caller has opted in:

```mermaid
flowchart TB
  S[suite job: install, intent, full command on dev-shell line] --> G
  N[lines job: node-lines action prints the line list] --> L22 & L24 & L26
  L22[line 22 job: node-lines action reads engines, nodejs_22 first on PATH inside nix develop] --> G
  L24[line 24 job] --> G
  L26[line 26 job: exits green when 26 is the suite line] --> G
  G[check gate: suite success AND lines success AND every line success-or-skipped]
```

On a pull request the line jobs are skipped, and the gate still reports `check`.

The packages here that use the Node runtime directly, and would declare engines, from a scan of non-test `src/` and `lib/`:

| Package                                                  | What it uses directly                              |
| -------------------------------------------------------- | -------------------------------------------------- |
| `alchemy-stack-layer`                                    | `process.cwd()`                                    |
| `effect-sim-kernel`                                      | `Reflect.get(globalThis, 'process')`               |
| `oxlint-plugin-dmmf-workflow`, `effect-schema-discovery` | `fs`, `path`                                       |
| `oxlint-plugin-test-discipline`                          | `child_process`, `fs`, `module`, `util`, `process` |
| `oxlint-config-recommended`                              | `fs`, `process`, `import.meta.resolve`             |
| `oxlint-config-cell-architecture`, `oxlint-config-dmmf`  | `import.meta.resolve`                              |
| `effect-schema-vite`                                     | `path`, `url`, `import.meta.resolve`               |
| `tsdown-config`                                          | `child_process`, `fs`, `path`, `Buffer`, `process` |
| `vitest-config`, `stryker-config`                        | `fs`, `process` in `lib/`                          |
| `oxlint-plugin-effect-platform`                          | `fs`, `path` once U1 reads `package.json`          |
| `effect-sim-kernel-tests` (private)                      | `node:async_hooks` in `tests/__fixtures__/`        |

`vitest` (`packages/runner/vitest`) depends on `@effect/platform-node` but uses no Node global itself, so it declares nothing (R4). The U1 rule's own run is the authority on this list. That run may add the other private packages (`make-boundary`, `import-origin`, `vitest-conformance`) if their tests use Node.

### Assumptions

- The prerequisite PR (the `NODE_RUNTIME_VERSION` export) merges before the line jobs are trusted, and each caller adds `"globalEnv": ["NODE_RUNTIME_VERSION"]` to `turbo.json`.
- Every caller uses turbo, with a test task named `test`.
- Every caller's flake has an input named `nixpkgs`.
- The line set stays hand-maintained (R2). Node 22 reaches EOL in April 2027, so that is the next edit to the list.

---

## Implementation Units

### PR1: systemfsoftware — rule, declarations, line jobs

Waits on: the separate `NODE_RUNTIME_VERSION` PR (merge order only).

### U1. The `node-runtime-needs-engines` rule

- **Goal:** code that uses the Node runtime directly fails lint unless its package declares `engines.node`.
- **Requirements:** R4.
- **Dependencies:** none.
- **Files:** `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/rules/node-runtime-needs-engines.ts`, its `.config.ts`, `src/rules/__tests__/node-runtime-needs-engines.test.ts`, `src/index.ts` (register and export the rule; `noNodeBuiltinImports` untouched), the plugin's API report; `packages/oxlint-presets/oxlint-config-dmmf/src/index.ts` and `packages/oxlint-presets/oxlint-config-cell-architecture/src/index.ts` (top-level rule and `jsPlugins` entry, plus the plugin dependency); the root oxlint config and root `package.json` lint step (KTD1, Reach); and `.changeset/` intents for the plugin (minor, new rule) and both presets.
- **Approach:** follow KTD1. The rule finds the nearest `package.json` from the linted file and reads `engines.node` and `private`. It lands at error in its own commit, after U2 has made the tree clean.
- **Patterns to follow:** `no-unported-time-source`, which already detects direct global calls such as `process.hrtime` and `setImmediate`.
- **Test scenarios:**
  - `Reflect.get(globalThis, 'process')` in a package with no engines is reported. This is the #1071 shape. So is ``Reflect.get(globalThis, `process`)``.
  - `globalThis.process`, `globalThis['process']`, `global.process`, `const { process } = globalThis`, a free `process.cwd()`, `Buffer.from`, `__dirname`, `clearImmediate` and `import.meta.resolve` are each reported.
  - `import 'node:fs'`, `import 'fs'`, `await import('node:fs')` and `export { x } from 'node:fs'` are reported.
  - The string literal `'process.hrtime'` is not reported.
  - A local binding named `process` is not reported.
  - The same code in a package whose `package.json` declares `engines.node` is not reported. An `engines.node` outside the KTD2 grammar is reported as malformed.
  - A file under `lib/` is checked, and a file matching a test pattern is not, unless the package is private.
  - These run on the rule tester. They catch detection and the `package.json` lookup, but not which packages a preset or the root pass reaches; the Verification run proves that.
- **Verification:** with U2 reverted, `pnpm check:local` reports the rule in every package in the table above, including the `rule-authoring` and toolchain packages, and in no other package.

### U2. Engines declarations

- **Goal:** each package the U1 rule reports declares `engines.node` in the KTD2 form, covering 22, 24 and 26.
- **Requirements:** R1, R3, R4.
- **Dependencies:** none. It lands before U1's commit.
- **Files:** `package.json` of each package in the High-Level Technical Design table, including `oxlint-plugin-effect-platform` (declared ahead of the rule that will need it) and the private `effect-sim-kernel-tests` (no changeset). One `.changeset/` intent each for the published ones through `pnpm change` (patch, KTD9).
  - The four selected packages with no `test` script (`oxlint-config-cell-architecture`, `oxlint-config-dmmf`, `vitest-config`, `stryker-config`) each gain one, with a test that loads the package's shipped entry. That is the code that differs across lines: `import.meta.resolve`, `fs`, `process`. Each test is put to the U2 Gemini ask under TEST-1. Without these, the KTD3 selector fails closed on those packages.
- **Approach:** take each floor once, at declaration, from the package's runtime dependencies in `pnpm-lock.yaml`. Examples: `tsdown` needs `^22.18.0 || ^24.11.0 || >=26.0.0`, `jsdom` needs `^22.22.2 || ^24.15.0 || >=26.0.0`, and `oxlint` needs `>=22.12.0`. No gate re-checks the floors later.
- **Patterns to follow:** `.changeset/README.md` and REPO-R2.
- **Test scenarios:** Test expectation: none -- manifest values, proved by U1 passing over the workspace.
- **Verification:** `pnpm check:local` exits 0 with U1 on, and `changeset-check.yml` accepts the intents.

### U3. The `node-lines` action and `reusable-ci.yml` line jobs with the `check` gate

- **Goal:** a caller sets one input and gets line jobs on queue drafts and the default branch, with an unchanged `checks / check` name.
- **Requirements:** R1, R2, R5, R6, R7.
- **Dependencies:** U2, so that this repository has something to select.
- **Files:** `.github/actions/node-lines/action.yml` (the inline selector, list and select modes, holding the only copy of the non-EOL list), `.github/workflows/reusable-ci.yml`.
- **Approach:**
  1. Add input `node-lines`: a command such as `pnpm exec turbo run test`, run with the action's filters appended. Empty means off.
  2. Add the `lines` job and the line jobs over its output with `fail-fast: false` (KTD3, KTD5, KTD7). They use the runner expression from `:51`, with its `refs/heads/main` replaced by the default-branch form (KTD4). The line step follows KTD5's order inside `nix develop`.
  3. Rename the existing job and add the `check` gate (KTD4). The gate fails on a failed or cancelled `lines` or line job.
  - Evaluator surface: its own commit.
- **Patterns to follow:** `reusable-checks.yml` for reaching this repository's own actions with `$/`, its gate job (`:625-627`), and `reusable-ci.yml:112-119,144-149` for cache restore and save.
- **Test scenarios:** Test expectation: none -- workflow wiring, proved on a real draft run (Verification).
- **Verification:**
  - On a draft queue run in one caller, a planted test in an engines-declaring package that asserts the dev shell's major fails the two other line jobs, and `checks / check` goes red.
  - With the plant removed, everything is green, and a rerun reports each line's tests as cached.
  - A pull request shows skipped line jobs and a gate lasting seconds.
  - A caller without the input sees its old job plus the gate.
  - An engines range outside the KTD2 grammar fails every line job and the U1 lint, each naming the package.
  - A package with a floor above the line's locked Node (for example `^22.99.0` against 22.23.5) fails the line 22 job with the floor and the runner version. It is not skipped.
  - A selected package with its `test` script removed fails its line jobs.
  - Every line job's log shows `node --version` at the line's major, and the suite line's job shows the skip.
  - The plant is never merged.

### U4. systemfsoftware's own CI

- **Goal:** this repository's queue drafts and default branch run its engines-declaring packages on 22 and 24.
- **Requirements:** R1, R6.
- **Dependencies:** U3 (the action).
- **Files:** `.github/workflows/reusable-checks.yml`, `.github/workflows/ci.yml`.
- **Approach:**
  1. Add the same `node-lines` input, `lines` job and line jobs to `reusable-checks.yml`, using `install-deps` with `node-version` and `suite-line` from the `lines` job (KTD6).
  2. Add the `lines` job and the line jobs to the gate's `needs`.
  3. In `ci.yml`, set the input only on the default branch and on `mergify/merge-queue/*`, next to the existing `profile` expression (`:85`).
  - Evaluator surface: its own commit.
- **Patterns to follow:** the `test` job (`reusable-checks.yml:429-441`).
- **Test scenarios:** Test expectation: none -- workflow wiring, proved by a draft queue run.
- **Verification:** a draft queue run with the U3 plant in `effect-sim-kernel` fails `the gate (pnpm check:ci)` through a line job, and the clean run passes.

### U5. Runbook

- **Goal:** the next agent knows how to opt in and how to read a red line job.
- **Requirements:** R7.
- **Dependencies:** U3, U4.
- **Files:** `.github/AGENTS.md`.
- **Approach:** cover the input, the `globalEnv` line callers need, the KTD2 engines form, and the KTD9 changeset class.
- **Test scenarios:** Test expectation: none -- doctrine docs.
- **Verification:** the runbook names the input, the action and the gate.

### PR2..n: each caller repository

Waits on: PR1 merged (needed before this group can start, because callers pin `reusable-ci.yml` at a SHA that must contain U3). These are separate PRs because each caller is a different repository.

### U6. Caller rollout

- **Goal:** each caller with code that uses Node directly declares engines and runs line jobs.
- **Requirements:** R8.
- **Dependencies:** U1, U3 (released and merged).
- **Files (per caller):** `.github/workflows/ci.yml` (bump the pin, set `node-lines`), `turbo.json` (`globalEnv`), the oxlint plugin or preset version, the `engines` of the packages the U1 rule reports, and `.changeset/` intents.
- **Approach:**
  1. Bump the lint preset first. Its failures list exactly the packages that need engines.
  2. Declare those engines with KTD9 changesets, then opt into line jobs.
  3. A caller with no reports takes only the pin bump and `globalEnv`.
  4. Start with the daemon, microVM and memfs repositories.
- **Test scenarios:** Test expectation: none -- per-repo wiring, proved by each caller's queue run.
- **Verification:** each caller's queue draft lands green with its line jobs. The last PR's body lists each caller as opted in, nothing to select, or blocked.

---

## Verification Contract

| Gate                                                                   | Applies to               | Done signal                                                      |
| ---------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------- |
| `pnpm check:local`                                                     | PR1, after the last edit | exits 0 with U1 at error                                         |
| Rule tests (`node-runtime-needs-engines.test.ts`)                      | U1                       | pass                                                             |
| Planted line-specific test on a draft queue run                        | U3, U4                   | red on the other lines before removal, green after. Never merged |
| Rerun with no changes                                                  | U3, U4                   | each line reports its own tests as cached                        |
| `gh run list -R <repo> --commit <sha>` plus `gh run view --log-failed` | every PR                 | the queue run is green (OPS-10)                                  |
| `changeset-check.yml`                                                  | U2, U6                   | accepts each intent                                              |

Full suites and microVM runs stay in CI (SF-WRK-4). No local mutation runs (REPO-D3).

## Definition of Done

- PR1 is merged through systemfsoftware's queue with the plan file in it, and U1's rule is at error over a clean tree.
- Each evaluator change was observed red before and green after, with the evidence in the PR body rather than committed.
- U6 is done for every caller, or the caller is listed with its blocker.
- No plant, probe or abandoned approach is left in any diff.

---

## Sources

- `packages/oxlint-plugin/oxlint-plugin-effect-platform/src/index.ts:39-74` and `packages/oxlint-presets/oxlint-config-recommended/src/index.ts:5,275` — the current import-only ban and where it applies.
- `packages/sim/effect-sim-kernel/src/internal/hostResources.ts:35-38` — the reflective `process` read.
- `packages/toolchain/vitest-config/package.json` (`files: ["lib"]`) and `packages/toolchain/stryker-config/lib/base.js` — shipped code outside `src/`.
- `.github/workflows/reusable-ci.yml:51,112-149`, `.github/workflows/reusable-checks.yml:429-441,625-627`, `.github/workflows/ci.yml:74-98`, `.github/actions/install-deps/action.yml:13-24`.
- `docs/solutions/runtime-errors/node-26-hides-pending-file-requests-from-the-kernel.md` and `docs/solutions/architecture-patterns/engine-package-not-host-package.md`.
- `repos/effect/.github/workflows/check.yml:146-180` and `repos/effect/packages/platform/node/package.json`.
- Measured on 2026-11-28: `nix eval --inputs-from . nixpkgs#nodejs_{22,24,26}.version` gave 22.23.5, 24.22.2 and 26.13.1. Lockfile engine floors came from `pnpm-lock.yaml`. Callers' `.mergify.yml` merge conditions name `checks / check`.
