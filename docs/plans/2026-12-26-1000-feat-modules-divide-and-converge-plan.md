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
- Execution profile: one pull request holds U1 to U3, in `packages/module-check` only. U4 is a later pull request in the first package that adopts the plugin, after an `@systemfsoftware/effect-machine` release that carries the check; until then nothing outside this workspace can install it.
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

A file `v` joins its reader `u` when all of these hold:

1. `v` is not public. Starting from each file the package's `exports`, `bin`, `main`, `module` and `types` lead to, no chain of re-exports reaches it, type re-exports included. When a code entry leads to no file of the package's tsconfig, the public surface is unknown and the rule reports nothing for that package.
2. Exactly one other file of the package reads `v`. Every file counts, over every program the tsconfig and its references give, tests and stories included: a static, type-only, dynamic or `import()`-type import, a re-export, and any relative string that names the file.
3. A top-level declaration of `u` mentions a name imported from `v`. A plain re-export does not count, and neither does a `v` that `u` imports or re-exports as a namespace: the join would leave nothing for it to name.
4. `v` holds no boundary. This follows from 6, since a boundary is no schema.
5. The exports of `v` form one group, as `unrelated-exports` counts them.
6. Each export of `v` is a type, an interface, a schema, or a class with an empty body that extends a schema. A schema is an expression made only of calls into Effect's `Schema*` modules and `pipe`, member reads, literals, objects, arrays and names. A private declaration may also be a literal value. There are no functions and no other statements.
7. Each value import of `v` from its own package leads to a file that meets 4, 6 and 7. A cycle of such files meets it.

Two such files that read only each other give one finding for the pair, and the author picks which one stays.

### Why the two rules cannot disagree

- Divide refuses a file with two boundaries or two groups. Conditions 4 and 5 keep converge off every such file.
- Joining `v` adds no boundary to `u`. Its declarations have no other reader, so they arrive without `export` and form no group of their own. The number of boundaries and groups in `u` stays the same.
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
- The counts come from a text scan of relative imports. The real rule, over the same code, refuses 96 files, joins at most 4 into one, and refuses none that another file reads. It is lower because it also counts readers in tests, and leaves a schema that holds a function where it is.
- Joining a service with its only layer was rejected: the recorded decision keeps them apart.
- Using the bundler's own module graph was rejected: it leaves out tests and stories, and a test run loads only part of a package.

## What this does not do

- A long file whose declarations are all connected still passes. No structural rule is known that refuses it and never refuses a good file. Review owns it.
- Helpers and components with one reader stay where they are.
- The type checker takes no plugins, so the refusal comes from the build, the test run and the command, not from the editor's type errors.

## Implementation Units

### U1. The rule, and a dry run

- Files: `packages/module-check/src/rules/single-reader-shape.ts`, `src/readers.ts` (who reads each file, and what is public), `src/rule.ts`, `src/rules.ts`, `src/checkPackage.ts`, `src/types.ts`, `tests/single-reader-shape.test.ts`, fixtures beside the existing ones, `README.md`, `etc/module-check.api.md`.
- A rule runs once for each program of the tsconfig today, so it would miss a test that a second program holds. Add a second kind of rule that runs once, over all programs, and make this one of that kind.
- Message: `src/order-total.schema.ts:1:1 [single-reader-shape] found: this file only declares schemas and types, and only src/order-total.ts reads it. fix: move its declarations into src/order-total.ts without "export", drop the import, and delete src/order-total.schema.ts.`
- Tests: one refused and one passing fixture for each condition; a schema read by one source file and one test passes; a schema reached through `exports` passes.
- Verification: run it read-only over a large codebase. Record how many files it refuses, the most files joined into one, and any refusal that is wrong. Stop here if the numbers are not close to the chosen row above.

### U2. Divide and converge never disagree

- Files: `packages/module-check/tests/single-reader-shape.property.test.ts`.
- Generate small packages of files, boundaries, schemas and imports, and write them to a temporary directory. No file gets both kinds of finding. Applying the message to a refused file adds no divide finding, and repeating it ends.
- Verification: drop condition 5 once and see the property fail.

### U3. The plugin

- Files: `packages/module-check/src/vite.ts`, `package.json` (`./vite` export), `tsdown.config.ts`, `tests/vite.test.ts`, `README.md`.
- `moduleCheck({ rootDir })` returns a plugin object typed here, so the package gains no dependency on Vite. `rootDir` defaults to the nearest directory with a `package.json`, from Vite's root or the working directory. It calls `checkPackage({ rootDir })` in `buildStart` and passes the findings to `this.error`. The engine reads the package's files from disk, so the verdict is the same when a test run loads one file and when a build loads all of them.
- It checks once, when the host starts. A build that watches starts again on each change, so it checks again. A dev server and a test run that watches do not: the check takes about 8 seconds on the largest package measured and blocks the server meanwhile, which is too much for every save.
- Tests: a real Vite build, a real Vitest run on one test file and a real tsdown build of a refused fixture each fail with the message; the same three pass on a good fixture and write the same output as without the plugin.
- The command stays for packages with no build, and next to the type check.

### U4. The first package (a later pull request)

- Needs the check on npm. It ships inside `@systemfsoftware/effect-machine` as `./module-check`, `./module-check/vite` and the `module-check` command, and `packages/module-check` stays private. The command is needed because a type check takes no plugin and some packages have no build. Three homes were weighed:
  - Its own package, `@systemfsoftware/module-check`. Rejected: the npm name does not exist, and the release workflow can only publish a name that does.
  - `@systemfsoftware/tsdown-config`. Rejected: it builds the check, so hosting it there is a dependency loop, and it has no build step of its own.
  - `@systemfsoftware/effect-machine`. Chosen: the rules recognise this package's `Workflow.make` and `Machine.make`, so both version together. The cost is that a program which never runs the check still downloads its files. `oxc-parser` is an optional peer so that no such program installs a native parser.
- One package that has at least one converge finding, so the change is seen to fail and then pass.
- In the same pull request: add the plugin to its build and its test configuration, turn off `schema-declaration-location` and `schema-file-exports-schemas-only` for that package, fix its findings, and amend `make-boundary-owns-a-decision.md`. Without the lint change, the two would refuse the same file for opposite reasons.
- Measure before the second package: findings of each kind, schema files joined and left with the reason, wrong refusals, build time added, and whether an agent fixes each finding on its first try from the message alone.
- The two lint rules are retired when the last package has moved.
