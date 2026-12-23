---
title: A gate caller that omits a new input gets the strictest default on every branch
date: 2026-12-23
category: integration-issues
module: reusable-ci
problem_type: integration_issue
component: tooling
symptoms:
  - "The change-intent check refuses a pull request into `beta` for prerelease versions that the base branch never receives"
  - "The same check passes through the tool's own reusable workflow"
root_cause: missing_workflow_step
resolution_type: config_change
severity: high
tags:
  - change-intent
  - reusable-workflow
  - beta
  - default-values
---

# A gate caller that omits a new input gets the strictest default on every branch

## Problem

The wrong assumption: teaching a gate's own reusable workflow to pass a new input updates every caller.
`changeset-management check` in `pnpm-release-management` reads a missing `--target-branch` as the base branch
(`refusesPrereleases`). That stays quiet for every caller until one has a second release branch; once that branch holds
a prerelease version, every pull request into it is refused.

## How to spot it

A tool fetched unpinned from another repository gains a flag whose absence is not neutral. Search the organisation's
workflows for the tool's name, not only for the workflow that ships with it.

## What would have caught it

Turning the check on for a repository with a `beta` branch before calling the beta channel done: no caller had both, so
nothing ran the path.
