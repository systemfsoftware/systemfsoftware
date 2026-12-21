---
title: "A withdrawn probe fixture left its integration test with no failing step"
date: 2026-12-20
category: test-failures
module: "@systemfsoftware/vitest-conformance"
problem_type: test_failure
component: testing_framework
symptoms:
  - "The failure-record integration scenario fails with ProbeFailure while the nested Vitest run captured no error"
  - "The step-failure scenario names a probe fixture that no longer exists"
root_cause: missing_workflow_step
resolution_type: test_fix
severity: high
tags:
  - vitest-conformance
  - nested-runner
  - failure-record
  - test-fixture
  - test-gate
---

# A withdrawn probe fixture left its integration test with no failing step

## Problem

The failure-record integration suite validates the rendered failure record by
running a real nested Vitest pass over probe fixtures. Its step-failure scenario
uses a Gherkin step that raises the exported `Unauthorized` error from the step
fixture. When the withdrawal removed that probe while leaving the integration
scenario in place, the nested run started but matched no failing test. The outer
scenario then failed in `ProbeFailure` while locating the expected error, so the
failure appeared to be a missing nested error rather than a missing fixture.

## Wrong assumption

The probe looked like test scaffolding that could be removed with the other
withdrawn tests, but it is part of the integration test's contract. The
integration test owns the boundary; its probe fixtures are inputs to the nested
run and do not need to claim the integration-test lane themselves. A Gherkin
behavior test committed with an integration suffix is treated as a unit test in
an integration file, and the pre-push test gate refuses it under `i_no_boundary`
("this is a unit test in an integration file"). The cause spans
`@systemfsoftware/vitest-conformance`: the `failure-record` integration suite
still held `STEP_PROBE` while the fixture that exported `Unauthorized` for the
failing step was gone.

## How to spot it

- A withdrawal or revert deletes a file under a probe-fixture area while a
  remaining integration test still holds a fixture path constant such as
  `STEP_PROBE`.
- The failing integration scenario reports that the nested run captured no
  error, or fails while looking up a file or assertion, instead of failing in
  the behavior it claims to test.
- A Gherkin Feature under a fixture area is offered as a committed test file;
  check whether an outer nested-run test is its real owner before changing its
  lane suffix.

## What would have caught it

Resolving every remaining reference to a deleted fixture symbol in the same
change would have identified `STEP_PROBE` before the withdrawal landed. Running
the failure-record integration suite before accepting the withdrawal would have
shown the `ProbeFailure` directly. The naming and boundary gate catches a Gherkin
probe committed as a test file, but it cannot catch a consumer that points at a
fixture deleted in the same sweep.

## Invariant

Keep nested probe fixtures named as fixtures beside the fixture data they use,
and never delete a fixture without removing or updating every consumer symbol
that names it in the same change.
