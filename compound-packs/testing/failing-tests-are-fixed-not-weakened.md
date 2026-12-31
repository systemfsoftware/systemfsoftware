---
title: Fix failing tests in the code under test, never by weakening or deleting tests
applies_when:
  - a test fails after a code change
  - a diff loosens an assertion, widens a tolerance, narrows property inputs or deletes a test
  - removing a package's tests or replacing a Feature scenario
tags: [testing, assertions, weakened-tests, deletion, package]
---

Match the remedy to the failure's cause (`SF-TST-5`, `SF-TST-7`):

- A valid test that fails on behaviour the system still owes is fixed in the code under test — never by loosening exact
  assertions to partial or containment matches, broadening expected error tags, widening tolerances or timeouts, or
  narrowing property generators to pass.
- A test whose only fault is how it reaches the code (a moved entrypoint or import, a real clock, or a changed boundary) is
  repaired at that seam, keeping its assertion intact.
- A test with a defective assertion (checking steps, configuration or layout, copying expected values from the code, unable
  to fail, or covering removed behaviour) is deleted without replacement (`SF-TST-5`). Removing a test that still proves
  behaviour of ours is valid only if the behaviour itself is removed or the same change proves it at the seam that observes
  it (`tests-use-the-narrowest-honest-seam.md`).
- A property-test timeout is a design failure (`SF-TST-7`): fix its input schema, or delete the test if it encodes one specific
  scenario. Never raise its timeout, lower its draws or run count, or narrow its generator to dodge the failure.

Scenarios whose `Then` checks only a third party's wire format, a config decoder, or copied implementation literals prove no behaviour of ours and are deleted without replacement.
If a `When` drove the consumer entry and `Then` inspected an unverified stub's request log, replace the assertion with the port's contract-suite fake read operation in the same
change (`port-fakes-share-a-contract-suite.md`). If a package's tests are deleted for breaking this pack, either delete the package and all callers or redesign it around a
published consumer surface with its first passing Feature in the same diff.

```diff
// WRONG: hiding a regression instead of fixing the calculation
- expect(s.total).toBe(1_250)
+ expect(s.total).toBeGreaterThan(0)
```
