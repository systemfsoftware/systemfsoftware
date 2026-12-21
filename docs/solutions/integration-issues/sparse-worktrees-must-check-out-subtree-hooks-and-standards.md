---
title: A sparse worktree omits the subtrees its hooks and standards link into
date: 2026-12-19
category: integration-issues
module: systemfsoftware
problem_type: integration_issue
component: tooling
symptoms:
  - "`wt switch --create` fails in pre-start with the worktrunk-scripts import map not found"
  - "A new worktree's index lists tracked subtree files that are absent from its working tree"
  - "The root coding-standards symlink has no target in a new worktree"
root_cause: config_error
resolution_type: config_change
severity: high
related_components:
  - tooling
  - git worktree
  - vendored subtrees
tags:
  - worktree
  - sparse-checkout
  - subtrees
  - hooks
  - worktrunk
---

# A sparse worktree omits the subtrees its hooks and standards link into

## Problem

The wrong assumption was that registering a subtree in `subtrees.toml` means
every worktree has its files. Worktree creation instead gives a new worktree a
sparse checkout: every registered subtree is left out unless its entry declares
`worktree_checkout = true` or lists paths with `worktree_keep`. Any worktree
contract that relies on a file inside such a subtree silently loses it.

## Wrong assumption

Tracked files are not the same as checked-out files. A repository that
registers a vendored subtree and then runs worktree hooks from that subtree must
declare the subtree for whole checkout, or keep the exact hook paths. Here the
pre-start hook command loads its `deno.json` import map from the
`worktrunk-scripts` subtree inside the new worktree, so the command cannot even
start once that subtree is excluded. The root coding-standards symlink also
points into the excluded `constitution` subtree.

## How to spot it

- A worktree hook fails before its script runs with a missing import map or
  missing script under the worktree path.
- The new worktree's index lists tracked subtree files, but its working tree
  has no matching directory; `git sparse-checkout list` shows negative
  `!/repos/<name>/` patterns.
- A tracked root symlink whose target lives in a vendored subtree resolves to
  nothing in the worktree.
- `WT_FULL_CHECKOUT=1` makes the same creation succeed, confirming the failure
  comes from sparse population rather than the hook itself.

## What would have caught it

Create or inspect a worktree after any change to the worktree population rules
and check that every path a worktree hook executes and every root symlink
target is present in the checkout. Treat a tracked path missing from a clean
worktree as a sparse-pattern defect, not a hook defect.

## Fix

Set `worktree_checkout = true` on the `worktrunk-scripts` entry because its
hooks run from every worktree, and on the `constitution` entry because the root
coding-standards symlink and routing docs read it. `worktree_keep` is the
narrower option for a subtree where only specific paths are needed. Other
vendored subtrees can stay excluded and be read through the subtree-path
helper.

## Related Issues

- [Worktree creation cost is the checkout](../performance-issues/worktree-creation-cost-is-the-checkout.md)
  records the checkout cost that sparse worktrees avoid.
