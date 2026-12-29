---
title: "A test under the library source root is a unit test or a workflow property, never a lane test"
date: 2026-12-29
category: conventions
module: "oxlint-plugin-test-discipline"
problem_type: convention
component: testing_framework
severity: high
applies_when:
  - "a test file under the library source root is named for a lane or imports a harness at run time"
  - "deciding whether a check belongs beside the module, in an in-source block, or in an application's tests folder"
tags: [test-placement, oxlint, test-lanes]
---

# A test under the library source root is a unit test or a workflow property, never a lane test

## The wrong assumption

A placement rule that sanctions a test file by its directory and by its property suffix assumes every other test in that directory is a unit test. It is not: a file named for a lane, or one whose imports select a harness at run time, can sit under a sanctioned directory and pass because the check reads neither the name against the lane table nor the imports for a harness lane. The rule's contract admits only a plain unit test or a workflow property, and a lane test starts a real service or drives the built package, so it belongs to the application or test package that ships the code.

## How to spot it

- A placement rule returns "allowed" for a sanctioned directory before reading the file's name or imports, so the positive unit-test condition is missing.
- The sanctioned set is keyed on one exclusion (the property suffix) rather than on both allowed names and the absence of a runtime harness lane.
- Renaming a lane test to a plain `<stem>.test.ts` changes its verdict while its imports still select the harness.
- A second rule keeps its own lane-word list, so the two rules can drift on which words name a lane.
- A directory option is described as a way to allow a lane, or a test under the source root passes when only its type-only imports name a harness.

## What would have caught it

Drive the placement rule over the pair (name, runtime imports), independent of the file's location:

- A plain `<stem>.test.ts` or `<stem>.test.tsx` and a dotted stem whose last segment is not a lane word (`<name>.workflow.test.ts`, `<name>.cell.test.ts`) pass inside a sanctioned directory and nested folders.
- Each lane word (`integration`, `differential`, `trace`, `conformance`, `runner`, `e2e`) is refused in both extension forms, inside the sanctioned directory and beside the source.
- A runtime harness import (`effect-gherkin-spec`, `differential-spec`, `trace-spec`, `conformance-spec`) is refused whatever the filename; a type-only import of the same harness passes.
- A configured directory option does not sanction a lane.
- The refusal's fix names both destinations: a test that needs a real service or the built package moves to the application's or test package's tests folder and drives the public surface; otherwise it is a unit test and drops the lane word.

## Architectural Invariants

- A pass under the library source root requires both the allowed name and the absence of a runtime harness lane; neither axis alone suffices.
- The lane-word set is the outside-src lane table plus `e2e`, read from one definition so the two placement rules cannot drift.
- A refusal states the destination, and another rule already refusing a case is reported rather than duplicated.
- `sanctionedDirs` names a directory and cannot allow a lane; the rule takes no new option for lanes.

## Related

- `docs/solutions/conventions/library-has-no-test-folder.md` — a library holds no test folder and its home table
