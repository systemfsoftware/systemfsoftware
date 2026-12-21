---
title: Compiler markers, not filename suffixes, determine decision, shell, and process membership
applies_when:
  - adding or moving a workflow, cell, process, schema, or pure helper
  - choosing which declarations belong in emitted pure artifacts or mutation targets
  - colocating a decision with its shell, schemas, or helpers
tags: [semantic-markers, decision-code, compiler, emitted-esm]
---

Declare decisions with `Workflow.make`, shells with `Sandwich.named` or `Sandwich.writer`, and processes with `Process.make`. `@systemfsoftware/cell-compiler` resolves those symbols through the TypeScript project. No filename suffix grants or removes membership.

A source file may contain a decision, its command and outcome schemas, pure helpers, and its shell. The manifest preserves each role and stable source identity. Emitted pure artifacts contain only validated decisions and their transitive pure dependency closure; shell and process implementations remain outside.

Import emitted decisions directly in workflow tests. Derive mutation targets from the same manifest with `sharedConfig(manifest)`. Never maintain a parallel source glob or rename a module to change its architectural classification.
