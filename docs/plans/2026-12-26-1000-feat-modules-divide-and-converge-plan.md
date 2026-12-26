---
title: Modules divide and converge, enforced by a Vite plugin - Plan
type: feat
date: 2026-12-26
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Modules divide and converge, enforced by a Vite plugin - Plan

## Goal Capsule

- Objective: a package's build fails when one file holds things that do not belong together, and when one thing is scattered over files that have no reason to be apart. The message tells a coding agent the exact next edit.
- Means: one new rule in `@systemfsoftware/module-check`, `single-reader-shape`, and one new entry, `@systemfsoftware/module-check/vite`, that runs the existing engine inside Vite, Vitest and Rolldown builds.
- Execution profile: `packages/module-check` only, then one package at a time takes the plugin in its own pull request.
- Stop conditions: stop if the dry run (U1) joins more than a handful of files into one, or refuses a file that a test or a story reads.

## Records read

- `docs/solutions/architecture-patterns/one-cell-cannot-hold-a-port-and-its-implementation.md`: a service and its layer stay apart. Unchanged; the new rule never touches a file that holds a boundary.
- `docs/solutions/architecture-patterns/make-boundary-owns-a-decision.md`: names the lint rules `schema-declaration-location` and `schema-file-exports-schemas-only`. They choose files by name and force the split this plan refuses. Amended by U4.
- `docs/solutions/architecture-patterns/label-routed-rules-are-unfalsifiable.md` and `compound-packs/check-hygiene/a-lint-rule-enforces-a-decision-it-never-makes-one.md`: a rule selects code by what it is, never by its name or place, and has no escape hatch.
- `docs/plans/2026-08-22-001-feat-workflow-command-schema-enforcement-plan.md` and `compound-packs/property-testing/drawn-values-reach-the-decision.md`: decisions keep the schemas given to `Workflow.make`. Joining a schema into its reader moves it and never removes it.

## Product Contract

### Requirements

- R1. **Divide.** The build fails on what `one-boundary` and `unrelated-exports` refuse today.
- R2. **Converge.** The build fails on a file that only declares schemas and types and has exactly one reader, and names the file to join it into.
- R3. No rule judges by length, file name, folder, comment, allowlist or suppression.
- R4. No file is refused by both. Following one message never causes the other.
- R5. The plugin writes nothing. Removing it changes no build output.
- R6. A package that has not added the plugin sees no change.
- R7. Each message names the file, what was found, and one edit that ends the finding.

### The converge rule

A file `v` joins its reader `u` when all of these hold, over every file of the package's tsconfig and its references, tests and stories included:

1. `v` is not reachable from the package's `exports`, directly or through re-exports.
2. Exactly one other file imports `v`, as a value or a type.
3. `u` uses a name from `v` in one of its own declarations. A plain re-export does not count.
4. `v` holds no boundary: no decision, machine, service, layer or table.
5. The declarations of `v` form one connected group.
6. Every declaration of `v` is a type, an interface, or a schema built from `effect` constructors. No functions and no statements with effects.
7. Every import of `v` from the same package is type-only, or leads to a file that itself meets 4 and 6.

Two such files that import only each other give one finding for the pair, and the author picks which one stays.

### Why the two rules cannot disagree

- Divide refuses a file with two boundaries or two groups. Conditions 4 and 5 keep converge off every such file.
- Joining `v` adds no boundary to `u`, and condition 3 ties the group of `v` to a declaration of `u`. The number of boundaries and groups in `u` stays the same.
- So each join removes one file and adds no divide finding, and each split lowers the number of extra groups or boundaries. Following the messages always ends.

U2 checks this as a property over generated packages. Not proved in Bend: a mistake is a wrong message that its reader sees at once.

## Alternatives considered

Each was followed to its end on a large TypeScript codebase of 5,379 source files, joining every refused file into its reader.

| Rule                                            | Files refused | Most joined into one | Largest result          |
| ----------------------------------------------- | ------------- | -------------------- | ----------------------- |
| Any file with one reader and no boundary        | 1,152         | 107                  | 21,189 lines            |
| The same, and it imports nothing in its package | 520           | 22                   | 2,708 lines             |
| **Only schemas and types (chosen)**             | 178           | 5                    | 2,677 lines, from 2,656 |

- The first two build the monoliths that divide exists to prevent. One reader is how a large thing is broken down, not a sign of scatter.
- The counts come from a text scan of relative imports. U1 repeats them with the real parser before anything is enforced.
- Joining a service with its only layer was rejected: the recorded decision keeps them apart.
- Using the bundler's own module graph was rejected: it leaves out tests and stories, and a test run loads only part of a package.

## What this does not do

- A long file whose declarations are all connected still passes. No structural rule is known that refuses it and never refuses a good file. Review owns it.
- Helpers and components with one reader stay where they are.
- The type checker takes no plugins, so the refusal comes from the build, the test run and the command, not from the editor's type errors.

## Implementation Units

### U1. The rule, and a dry run

- Files: `packages/module-check/src/rules/single-reader-shape.ts`, `src/rules.ts`, `src/types.ts`, `tests/single-reader-shape.test.ts`, fixtures beside the existing ones, `README.md`, `etc/module-check.api.md`.
- Message: `src/order-total.schema.ts:1:1 [single-reader-shape] found: this file only declares schemas and types, and only src/order-total.ts reads it. fix: move its declarations into src/order-total.ts, drop the import, and delete src/order-total.schema.ts.`
- Tests: one refused and one passing fixture for each condition; a schema read by one source file and one test passes; a schema reached through `exports` passes.
- Verification: run it read-only over a large codebase. Record how many files it refuses, the most files joined into one, and any refusal that is wrong. Stop here if the numbers are not close to the chosen row above.

### U2. Divide and converge never disagree

- Files: `packages/module-check/tests/divide-and-converge.property.test.ts`.
- Generate small packages of files, boundaries, schemas and imports. No file gets both kinds of finding, and joining a refused file adds no divide finding.
- Verification: drop condition 5 once and see the property fail.

### U3. The plugin

- Files: `packages/module-check/src/vite.ts`, `package.json` (`./vite` export), `tsdown.config.ts`, `tests/vite-plugin.test.ts`, `README.md`.
- `moduleCheck()` returns a plugin object typed here, so the package gains no dependency on Vite. It calls `checkPackage({ rootDir })` once in `buildStart` and passes the findings to `this.error`. The engine reads the package's files from disk, so the verdict is the same when a test run loads one file and when a build loads all of them.
- In a dev server or a watch, it checks again when a file changes and shows the finding as an error.
- Tests: a real Vite build, a real Vitest run on one test file and a real tsdown build of a refused fixture each fail with the message; the same three pass on a good fixture and write the same output as without the plugin.
- The command stays for packages with no build, and next to the type check.

### U4. The first package

- One package that has at least one converge finding, so the change is seen to fail and then pass.
- In the same pull request: add the plugin to its build and its test configuration, turn off `schema-declaration-location` and `schema-file-exports-schemas-only` for that package, fix its findings, and amend `make-boundary-owns-a-decision.md`. Without the lint change, the two would refuse the same file for opposite reasons.
- Measure before the second package: findings of each kind, schema files joined and left with the reason, wrong refusals, build time added, and whether an agent fixes each finding on its first try from the message alone.
- The two lint rules are retired when the last package has moved.
