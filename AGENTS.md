# systemfsoftware

TypeScript libraries and tooling for pure-core/imperative-shell architecture, Effect-TS integration, and deterministic testing.

## Standing Law

The org-wide `CODING_STANDARDS.md`, `REVIEW.md` and `GRADERS.md` live in `repos/constitution/`; Routing says when to load each.

Startup: confirm working directory and active task; run `pnpm check:local` and repair failures before adding scope.

## Routing

Load docs on-demand when triggers fire; do not perform eager multi-spec reads at startup.

| Doc                                                                         | Trigger                                                                                                                    |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `repos/constitution/CODING_STANDARDS.md` and `repos/constitution/REVIEW.md` | you plan, write, review or propose a test                                                                                  |
| `repos/constitution/GRADERS.md`                                             | you build or change a check (a lint rule, CI job, hook, threshold or rubric)                                               |
| `CONCEPTS.md`                                                               | domain vocabulary, taxonomy, or convention lookup                                                                          |
| `.github/AGENTS.md`                                                         | CI check failure or workflow modification                                                                                  |
| `docs/solutions/`                                                           | researching past decisions, postmortems, or known patterns (categorized with YAML frontmatter: module, tags, problem_type) |

## Stack & Conventions

- Run `pnpm --filter <pkg> <cmd>` from workspace root; never `cd` into packages, never `npx`.
- Production code must use `@systemfsoftware/effect-cell-types` for workflow and cell contracts.
- Production code must use `@systemfsoftware/effect-schema-vite` to auto-discover Schema exports and run property tests.
- Lint via per-package `oxlint.config.ts`; production code must use the `all` preset. Gate: `pnpm check:local`.
- When code breaks a lint rule, change the code; a rule is loosened or exempted only to fix a demonstrated false positive, under `SF-GATE-5`.
- Run a package's tests on another runtime as another project in its Vitest `projects` configuration, never a second test runner or a new test-file suffix.
- Use npm's `semver` package for all version and range parsing, comparison and satisfaction checks; never hand-roll version or range regexes.

## Surface Classes

| Surface       | Examples                                                      | Rule                                                                                            |
| ------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Evaluator** | `nix/deno-tool.nix`, `.github/workflows/`, `.github/actions/` | Its own commit, never shared with the work it judges; gate observed red before and green after. |
| **Doctrine**  | `CONCEPTS.md`, every `AGENTS.md`, `docs/solutions/`           | Editable, but never an input to a gate.                                                         |
| **Editable**  | `packages/*/`, `scripts/`, `docs/`, `tsdown.config.ts`        | Edit freely; `SF-GATE-5` governs loosening a constraint.                                        |

## Directory Map

Root doctrine file `CONCEPTS.md`. Run `pnpm map` for current packages, publish targets, and leaf coverage.

| Directory         | What it is                                                     | Governance                               |
| ----------------- | -------------------------------------------------------------- | ---------------------------------------- |
| `packages/`       | Workspace packages published for external adopters             | Root invariants plus hook-delivered leaf |
| `repos/`          | Vendored third-party trees (`subtrees.toml`), read-only        | `REPO-S3` read-only; `REPO-W4`           |
| `scripts/`        | Release and harness tools (`tools/`)                           | Editable except Evaluator scripts        |
| `.github/`        | CI workflows and reusable actions; `.github/AGENTS.md` runbook | Evaluator                                |
| `.claude/`        | Harness settings                                               | Evaluator                                |
| `docs/`           | Plans, audits, notes (`docs/solutions/` is Doctrine)           | Editable                                 |
| `compound-packs/` | Architectural rule packs and design law citations              | Doctrine                                 |
| `omp/`            | OMP plugin packages                                            | Leaf-governed                            |
| `agent-plugins/`  | Distributable agent-plugins.org plugins                        | Leaf-governed                            |

## Rules — Must Hold At Done

Every row is load-bearing and names its runnable gate.

| ID          | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                     | Gate                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **REPO-S3** | `repos/` is a vendored third-party reference subtree; never edit it.                                                                                                                                                                                                                                                                                                                                                                     | judge                                                                                       |
| **REPO-S4** | Never hand-edit `package.json#exports` or `publishConfig.exports` on a tsdown package; edit `tsdown.config.ts`.                                                                                                                                                                                                                                                                                                                          | `review`                                                                                    |
| **REPO-S5** | A package lives at `packages/<family>/<name>` or `packages/<name>`, and `<name>` is its unscoped npm name. A family folder holds ≥2 packages that share one named concept and build on an anchor inside it; a package consumed by more than one family, or with no family, stays at `packages/<name>`. Never add a grab-bag folder, and never name a family folder after a directory segment a path-matching lint rule treats specially. | `review`                                                                                    |
| **REPO-O1** | Packages under `packages/`, `omp/`, and `agent-plugins/` are owned outright. Do not treat as forks or defer to external upstreams; refactor like first-party code.                                                                                                                                                                                                                                                                       | `review`                                                                                    |
| **REPO-W4** | Resolve third-party questions by reading the vendored tree in `repos/`, never from memory or `node_modules` (built `dist/`). Cite the vendored path read.                                                                                                                                                                                                                                                                                | `review`                                                                                    |
| **REPO-W7** | The repo is the subject under test, not the warrant. Precedent, installed rules, or existing patterns do not justify a design; derive from principles.                                                                                                                                                                                                                                                                                   | `review`                                                                                    |
| **REPO-W8** | Costly-to-reverse choices (frameworks, wire formats, shared boundaries, wide dependencies) must be researched before adoption: evaluate ≥2 alternatives and record under `docs/`.                                                                                                                                                                                                                                                        | `review`                                                                                    |
| **REPO-D1** | Target behaviour implemented and exercised, `pnpm check:local` run after last edit, work delivered as a pull request watched to green. Tree left restartable.                                                                                                                                                                                                                                                                            | `pnpm check:local` exits 0; `gh pr checks --watch --fail-fast` exits 0                      |
| **REPO-D2** | A pull request must introduce at most one plan file in `docs/plans/`; consolidate multiple plans before pushing.                                                                                                                                                                                                                                                                                                                         | judge                                                                                       |
| **REPO-D3** | Never start local mutation runs; mutation scores are evaluated in CI via the advisory Mutation workflow report.                                                                                                                                                                                                                                                                                                                          | `@systemfsoftware/stryker-js` refuses `run` outside CI (static lane plants one)             |
| **REPO-R1** | Packages are pre-1.0 ALPHA; make breaking changes directly when cleaner rather than waiting for major releases, unless blocking an active user migration.                                                                                                                                                                                                                                                                                | `pnpm exec commitlint` accepts `api!` and `BREAKING CHANGE:`                                |
| **REPO-R2** | If a publishable package's `turbo build` hash changed, ship a `.changeset/` intent via `pnpm change --bump <none\|patch\|minor\|major>` (for a package tagged at its current version, `none` = packed tarball byte-identical and any tarball change earns at least `patch`; see `.changeset/README.md`). Body ships verbatim as CHANGELOG — consumer-observable facts only.                                                              | `.github/workflows/changeset-check.yml` decides if required; `review` decides bump and body |
| **REPO-C1** | `type(scope): subject` with no trailing period. Keep subjects concise.                                                                                                                                                                                                                                                                                                                                                                   | `pnpm exec commitlint --edit <msgfile>`                                                     |
| **REPO-C2** | Valid types: `feat`, `fix`, `chore`, `build`, `ci`, `deps`, `docs`, `perf`, `refactor`, `revert`, `style`, `test`. Config-only changes cannot be `feat` or `fix`.                                                                                                                                                                                                                                                                        | `pnpm exec commitlint` via `commit-msg` hook                                                |

## Verification Commands

```bash
# Local pre-delivery verification chain
pnpm check:local

# CI verification watch
gh pr checks --watch --fail-fast
```
