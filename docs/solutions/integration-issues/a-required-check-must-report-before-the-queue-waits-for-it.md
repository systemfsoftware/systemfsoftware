---
title: A required check must report once before the merge queue waits for it
date: 2026-12-26
category: integration-issues
module: .github/workflows/locked-surfaces.yml
problem_type: integration_issue
component: tooling
severity: high
symptoms:
  - every queue draft passes its suite and never merges
  - the workflow's runs end in `startup_failure` with no job, log or check run
root_cause: config_error
resolution_type: config_change
tags:
  - merge-queue
  - pull-request-target
  - required-check
---

# A required check must report once before the merge queue waits for it

## Problem

A merge condition named a check whose workflow ran on `pull_request_target`. GitHub refuses that trigger on public repositories unless an Actions policy allows it. The run ends in `startup_failure` and creates no check, so the queue waits for a result that never comes, and nothing merges.

The API gives no reason. The run's web page does: "GitHub restricts `pull_request_target` on public repositories by default."

## Solution

Run the check on `pull_request`, and take the script that judges from the target branch. Such a workflow runs as the pull request has it, so keep pull requests from rewriting it in the merge queue's own rules, which are read from the default branch:

```yaml
queue_conditions:
  - "-modified-files = .github/workflows/locked-surfaces.yml"
  - "-removed-files = .github/workflows/locked-surfaces.yml"
```

## Prevention

Land the workflow first and see it report on a real pull request. Make the queue require it in a second change.
