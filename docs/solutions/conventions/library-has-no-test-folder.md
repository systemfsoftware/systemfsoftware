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

A library package can hold `tests/` and `tests/__fixtures__/` folders the way an application can, and a schema may be declared beside a test or in a fixture because only the test reads it.

Both halves fail. `tests/` and `__fixtures__/` exist for checks that need the built package, a real runner or a real service; those checks belong to the application that ships the package, not to the library it depends on. A schema written in test scope is production domain that grew in the wrong place: the test asserts against a copy of the contract, the copy drifts from the shipped schema, and no production caller ever compiles against the test's version.

The first half compound-failed inside the rule set itself. The placement rules did not share one table of homes: one refused a plain unit test in `src/**/__tests__/` (`no-test-file-in-src`), another demanded that exact folder (`unit-test-home`), a third forbade the `it` and `expect` calls that a private-function in-source unit test needs (`in-source-test-prop-only`), and several fixes sent a reader back to `tests/` — a folder the library prohibition now refuses.

## How to spot it

- **A Fix line names `tests/` or `tests/__fixtures__/` for a library check.** Every rule message is a placement instruction; reading each `Fix` against the home table is the cheapest audit. A fix that lands in a folder another rule refuses is a contradiction, not a suggestion.
- **Two rules disagree on one fixture.** A generated schema entry point sanctioned under `src/`, a plain `<stem>.test.ts` inside `src/**/__tests__/`, or an in-source block testing a private function must pass every rule that sees it. When one rule reports a file a sibling calls legal, the split is the defect.
- **A schema constructor appears in a test file, or a test imports from a test path.** Grep the syntax for `Schema.Struct`, `Schema.Union`, `S.suspend` and their siblings in `*.test.*` files. Lexically resolve each relative import from the test file against its directory: a resolved path crossing `tests/`, `__tests__/` or `__fixtures__/`, or a test-file basename, is a test path and the imported schema is test-owned.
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

1. **Folder gate.** A library holds no `tests/` or `__fixtures__/` folder; a path segment equal to either is refused unless the file lies under a configured application folder. No application-folder name is built in: the rule takes the folder list as a required option, and a missing option is a configuration error.
2. **Message gate.** Run every rule's rendered message against the forbidden destination list. Any message that sends a test to `tests/` or `tests/__fixtures__/` fails, including messages in rules outside the placement plugin and messages phrased as "enable this rule under `tests/`".
3. **Schema-origin gate.** In test scope, a schema declared in the test file is refused, and a schema imported from a test path is refused; a schema imported from the package's source module is legal. The rule to extend is the one that already tracks schema provenance in test scope, not a new rule beside it.

## Invariants

- **A test's Fix lands in a home every other rule admits.** A rule may forbid a location and name the one replacement; it may not name a location another rule forbids.
- **Test paths are not schema homes.** A schema is declared in the source module that owns the value; a test imports it from there. A test-folder or fixture schema is deleted and replaced by the source schema, never kept as a divergent copy.
- **A library folder prohibition is generic.** `tests/` and `__fixtures__/` are refused by name for every library; application folders are configuration, not part of the plugin. A folder name that belongs to one repository never becomes a rule constant.
- **Legal homes survive every rule together.** One plain unit test in `src/**/__tests__/` and one private-function `import.meta.vitest` block must each pass the whole rule set; a rule whose only remaining verdict refuses a legal home is removed, not narrowed into a second convention.

## Related

- `docs/solutions/design-patterns/test-owned-refinement-hid-a-production-domain.md` — a test-owned schema refining a production value hid the domain invariant
- `docs/solutions/conventions/unsanctioned-property-lane-rehomed-as-deterministic-universals.md` — deriving a test's home from its subject's shape rather than a filename
