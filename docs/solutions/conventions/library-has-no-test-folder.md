---
title: "A library holds no test folder, and a schema declared for a test hides the production domain"
date: 2026-12-29
category: conventions
module: "oxlint-plugin-test-discipline"
problem_type: convention
component: testing_framework
severity: high
applies_when:
  - "a placement rule sends a test under src/ to tests/ or tests/__fixtures__/ in a library package"
  - "a test file declares an Effect Schema or imports one from a test folder"
  - "two placement rules disagree on whether a test file is legal"
  - "deciding the home of a check: workflow property, unit test beside the module, in-source block, type test, or an application folder"
tags: [test-placement, oxlint, effect-schema, library-boundaries, fixtures]
---

# A library holds no test folder, and a schema declared for a test hides the production domain

## The wrong assumption

A library package can hold `tests/`, `test/` and `tests/__fixtures__/` folders the way an application can, and a schema may be declared beside a test or in a fixture because only the test reads it.

Both halves fail. `tests/`, `test/` and `__fixtures__/` exist for checks that need the built package, a real runner or a real service; those checks belong to the application that ships the package, not to the library it depends on. A schema written in test scope is production domain that grew in the wrong place: the test asserts against a copy of the contract, the copy drifts from the shipped schema, and no production caller ever compiles against the test's version. A schema imported from a fixture is the same copy, even when the file name never says "schema" and even when the fixture is one folder away from the test.

The first half compound-failed inside the rule set itself. The placement rules did not share one table of homes: one refused a plain unit test in `src/**/__tests__/` (`no-test-file-in-src`), another demanded that exact folder (`unit-test-home`), a third forbade the `it` and `expect` calls that a private-function in-source unit test needs (`in-source-test-prop-only`), and several fixes sent a reader back to `tests/` — a folder the library prohibition now refuses.

## How to spot it

- **A Fix line names `tests/`, `test/` or `tests/__fixtures__/` for a library check.** Every rule message is a placement instruction; reading each `Fix` against the home table is the cheapest audit. A fix that lands in a folder another rule refuses is a contradiction, not a suggestion.
- **Two rules disagree on one fixture.** A generated schema entry point sanctioned under `src/`, a plain `<stem>.test.ts` inside `src/**/__tests__/`, or an in-source block testing a private function must pass every rule that sees it. When one rule reports a file a sibling calls legal, the split is the defect.
- **A property draw is judged by where it comes from, not by its name.** Read every element of the `of` array on an `it.prop` call. An element built in the call (`S.Struct({ ... })`, a pipe, a literal), a binding declared in the test file (a local const or a local class), or a binding imported from a test path (`tests/`, `test/` outside `src/`, `__tests__/`, `__fixtures__/`, or a test file) is test-owned. A binding imported from package source or straight from a package such as `S.Int` is legal. Ordinary calls such as `S.decodeUnknownSync(Order)(raw)`, `S.toEquivalence(Order)` and `S.is(Order)` merely use a schema and are not draws. A fixture whose name contains no "schema" is still a schema origin if the property draws it, and a namespace import from a fixture is still a test-path import.
- **A workflow subject is left to the rule that owns it.** `workflow-property-draws-command` already reports a wrong draw for a workflow subject; the schema-origin rule stays silent for that property so one mistake gives one report.
- **A rule has only a placement check left and a stronger sibling already owns that check.** Two rules reporting the same file with different destinations cannot both be right; the narrower one (`unit-test-home`) or the one a new legal home contradicts (`in-source-test-prop-only`) has nothing left to say and is deleted rather than rewritten.

## What would have caught it

Write the home table first, then derive every rule's expected and fix text from it:

| Check                                                    | Home                                                                                |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Workflow property                                        | `src/**/__tests__/<stem>.workflow.property.test.ts`, drawing the workflow's command |
| Unit test of an exported function                        | `src/**/__tests__/<stem>.test.ts` beside the module                                 |
| Unit test of a private function                          | an `import.meta.vitest` block in its own module                                     |
| Type test                                                | `test-types/`                                                                       |
| Needs the built package, a real runner or a real service | an application folder                                                               |

Then apply three gates:

1. **Folder gate.** A library holds no `tests/`, `test/` or `__fixtures__/` folder; a path segment equal to any of them is refused unless the file lies under a configured application folder, and `test/` under `src/` is allowed because it can be a module name. Judge the path relative to the working directory, never every segment of an absolute path: a checkout under a folder called `tests` would otherwise refuse every file. No application-folder name is built in: the rule takes the folder list as a required option, and a missing option is a configuration error.
2. **Message gate.** Run every rule's rendered message against the forbidden destination list. Any message that sends a test to `tests/`, `test/` or `__fixtures__/` fails, including messages in rules outside the placement plugin and messages phrased as "enable this rule under `tests/`".
3. **Schema-origin gate.** Judge the elements of each `it.prop` `of` draw, not schema declarations or names. Refuse an element built in the call, whose binding is declared in the test file, or whose binding is imported from a test path; accept an element imported from package source or straight from a package such as `S.Int`. A workflow subject stays silent here because `workflow-property-draws-command` reports its wrong draw. The rule to extend is the one that already tracks schema provenance, not a new rule beside it.

## Invariants

- **A test's Fix lands in a home every other rule admits.** A rule may forbid a location and name the one replacement; it may not name a location another rule forbids.
- **Test paths are not schema homes.** A schema is declared in the source module that owns the value; a test imports it from there and draws it in `it.prop`. A test-folder or fixture schema is deleted and replaced by the source schema, never kept as a divergent copy; names and namespace imports do not make it source.
- **A library folder prohibition is generic.** `tests/`, `test/` and `__fixtures__/` are refused by name for every library, judged from the working directory, with `test/` under `src/` left to be a module name; application folders are configuration, not part of the plugin. A folder name that belongs to one repository never becomes a rule constant.
- **One mistake gives one report.** A property whose subject is a workflow belongs to `workflow-property-draws-command`; the schema-origin rule does not report the same wrong draw.
- **Legal homes survive every rule together.** One plain unit test in `src/**/__tests__/` and one private-function `import.meta.vitest` block must each pass the whole rule set; a rule whose only remaining verdict refuses a legal home is removed, not narrowed into a second convention.

## Related

- `docs/solutions/design-patterns/test-owned-refinement-hid-a-production-domain.md` — a test-owned schema refining a production value hid the domain invariant
- `docs/solutions/conventions/unsanctioned-property-lane-rehomed-as-deterministic-universals.md` — deriving a test's home from its subject's shape rather than a filename
