---
title: CI checks catch defects in shipped artifacts and never grade the repository itself
applies_when:
  - adding a CI job, script, hook or test, or changing what one checks
  - adding an LLM judge, calibration data or a recorded judge output
  - committing screenshots, run logs or judge verdicts as proof that a change works
  - auditing, consolidating or removing existing checks
tags: [ci, self-grading, judges, evidence, checks, duplicates]
---

Never add a CI grader that judges the repository's own prose with an LLM, or a merge gate on CI timings or CI cost. Deterministic boundary contracts are permitted and encouraged: manifest and export consistency, closed task-graph membership, workflow and merge-queue contracts, dependency release-age checks, and locked-surface build and security boundaries.

Never duplicate a check: two checks catching the same defect on the same files are one check too many.

Testing a tool the repository ships against a planted violation tests that product and is fine.

Never commit an LLM judge, calibration set, recorded judge output, screenshot or run log to grade or prove the repository's own change. Judgment belongs in review, and proof belongs in the pull request description.

```yaml
# WRONG: blocks merge on CI duration cost instead of a build or security contract
- run: scripts/enforce-ci-minutes-budget
```
