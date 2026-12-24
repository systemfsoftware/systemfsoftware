---
title: A Deleted Package Is Not a Release Subject at the Changeset Gate
date: 2026-12-23
category: docs/solutions/tooling-decisions
module: intent versioning
problem_type: tooling_decision
component: tooling
severity: high
applies_when:
  - A change deletes a publishable workspace package together with the changesets that owed it a release
  - A release gate computes which packages owe a changeset intent from a change between two trees
resolution_type: config_change
tags:
  - changesets
  - release-gate
  - deleted-packages
  - workspace-membership
  - monorepo
---

# A Deleted Package Is Not a Release Subject at the Changeset Gate

## Context

A package deleted by a change has no manifest at head to carry a version bump.
The shared changeset gate is `gateChanges` in the `@systemfsoftware/changeset-engine`
package. When it charged a release intent for every publishable package whose
manifest disappeared between base and head, a package move or extraction
failed the gate even though it moved or deleted the package's pending intents
alongside the package itself.

## Guidance

**The wrong assumption:** a package changed by deleting its manifest is still
a release subject, so the gate must require an intent for it. That treats the
base tree's package list as the billing list. A bump can only be applied to a
package present at head; a deleted package has no head manifest, so an intent
for it is unsatisfiable.

**The rule:** a release demand is keyed on **head workspace membership**. A
package absent at head is not a release subject and owes no intent. A package
whose directory merely moved is still a workspace member at head and still
owes every pending intent for its name. A living package whose manifest
changed still owes an intent.

**How to spot it:** compare the package names the gate says owe an intent
with the head workspace membership. If a demanded name has no manifest at
head, the gate is billing a deleted package. If a moved package has a manifest
at head under another directory, it is still live and its demand is real.

**What would have caught it:**

- A gate property over the two cases: deleting a package together with its
  intents passes, while moving a package and dropping its major intent still
  fails naming the package and the owed bump.
- A before/after run of `gateChanges` over a real package deletion, showing
  rejection before the head-membership filter and acceptance after, while a
  non-deleted package change without its intent still fails.

## Why This Matters

A deletion's intent side must be swept in the same change (see the unknown
package failure below). If the gate still bills the deleted package, the
author either cannot land the deletion or must strip every pending intent
without carrying its release note to the new home. Keying release demands on
head membership makes deleting or moving a package coherent without weakening
the intent requirement for packages that still exist.

## When to Apply

- Removing or extracting publishable workspace packages.
- Changing which packages a changeset or release gate treats as owing a bump.
- Reviewing a package-move pull request whose changeset gate names deleted
  packages.

## Examples

- Deleting `@example/pkg` and its pending intent in one change: no intent is
  owed for the deleted name; other live packages in the same changesets keep
  their demands.
- Moving `@example/pkg` from one workspace directory to another while keeping
  its manifest: the package is live at head, so dropping its major intent still
  fails.
- Updating a live package's manifest without an intent: still fails.

## Related

- `docs/solutions/tooling-decisions/changeset-gate-enforces-intent-name-liveness.md`
- `docs/solutions/runtime-errors/pnpm-versioning-unknown-package-deleted-intent.md`
