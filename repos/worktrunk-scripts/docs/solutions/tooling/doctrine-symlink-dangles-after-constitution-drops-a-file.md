---
title: A root doctrine symlink dangles after the vendored constitution drops the file it points to
date: 2026-11-13
last_updated: 2026-12-18
category: tooling
module: doctrine
component: vendored constitution links
problem_type: best_practice
severity: low
applies_when:
  - Updating a vendored constitution subtree
  - Removing a doctrine file referenced by a root symlink or AGENTS.md route
tags: [subtree, symlink, constitution, vendored-docs]
---

# A root doctrine symlink dangles after the vendored constitution drops the file it points to

## Context

A root doctrine symlink pointed at a file owned by the vendored constitution. When an upstream subtree update removed that file, the symlink survived unchanged and resolved to nothing. `AGENTS.md` still routed readers through it, and every repository vendoring this repository inherited the same dangling link.

## Guidance

### Wrong assumption

The subtree update was treated as a change confined to the vendored tree: if the import succeeded, the repository was assumed consistent. But Git tracks the symlink blob, not the target it names. Deleting the vendor file and keeping the root symlink are independent path changes, so the import applies cleanly while leaving a broken pointer. A symlink that still exists is not proof that its target still exists.

### How to spot it

- A root symlink points into a vendored subtree and its target is missing after an import.
- A doctrine routing table or instruction file still names a root link or file that the vendor event removed or renamed.
- A repository vendoring this subtree receives the link without its target, or the subtree import materializes an empty placeholder.

### What would have caught it

A post-import invariant that every workspace symlink resolves, paired with a review of doctrine references for paths removed from the vendor tree. Treating a vendored file deletion as a workspace reference change catches the break in the same update. A root doctrine link should exist only for a path the vendor guarantees; when the vendor replaces a doctrine file, readers must be retargeted to the surviving document and the old link deleted rather than kept as a compatibility alias.

## Why This Matters

A dangling doctrine link silently strands every reader and every downstream repository that vendors this one. The failure looks like a broken reference at read time, long after the subtree import that introduced it.

## When to Apply

- Updating a vendored constitution or other doctrine subtree.
- Removing or renaming a vendored file that a root symlink or instruction route names.
