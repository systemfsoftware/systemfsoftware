---
title: The workflow constructor boundary, not a filename, owns a decision
date: 2026-08-16
topic: architecture-patterns
problem_type: architecture_pattern
---

# The workflow constructor boundary, not a filename, owns a decision

The organizing unit is the workflow constructor boundary: the brand (`WorkflowBrand`, applied by the constructor `make`) forces every running decision through a
constructor, and the `Sandwich` chain's `decide` step demands the brand.

## What owns a decision now

- **Purity and one-path inside a decision** — the `make` boundary. The compiler refuses an unbranded
  `decide`; `make-body-purity` and `workflow-match-exhaustive`
  (`@systemfsoftware/oxlint-plugin-dmmf-workflow`) are scoped to `Workflow.make` argument bodies.
- **Branching density** — `make-body-purity` allows one guard and then exhaustive `Match` in a decision,
  and `complexity` is 1 in `*.workflow.ts` and 2 elsewhere under `src/`
  (`@systemfsoftware/oxlint-config-dmmf`). That the shell decides nothing is owned by review.
- **Where a decision lives** — `make-file-location`, `workflow-file-make-presence`,
  `workflow-file-export-topology`, `damp-workflow-stem` and `decision-code-imports`
  (`@systemfsoftware/oxlint-plugin-dmmf-workflow`): one decision per `<stem>.workflow.ts`, named after
  its one export, importing decision code only. The constructor still decides what is a decision; these
  rules decide where it sits.
- **What a command is** — the compiler: a schema class with `fields`. When it declares
  `Workflow.InstrumentationBrand`, the label keys are fields of the class and the values attribute keys.
- **What a workflow property draws** — `workflow-property-draws-command`
  (`@systemfsoftware/oxlint-plugin-test-discipline`): the workflow's own command class and nothing else.
- **A hand-written `_tag` member** — no lint rule. A plain tagged type, `Data.TaggedEnum` and
  `Data.TaggedError` are allowed, because syntax cannot show whether a value crosses a boundary. The
  command, decision and error a `Workflow.make` takes are still schemas.
- **Where a schema may be declared** — `schema-declaration-location` and
  `schema-file-exports-schemas-only` (`@systemfsoftware/oxlint-plugin-effect-schema`): a module-scope
  schema lives in a `*.schema.ts` or in the owning `<stem>.workflow.ts`, and a schema file exports
  schemas only.
- **Top-level entrypoints** — the `entrypoint-*` rules
  (`@systemfsoftware/oxlint-plugin-effect-platform`); they gate on the exact basename `main.ts`.
- **Duplicated generated laws** — `prop-generated-law-duplicate`
  (`@systemfsoftware/oxlint-plugin-test-discipline`).

## What is unowned

An obligation with no mechanical channel behind it is carried by review alone, and this is the record
rather than an implication: nothing requires a module to declare a Description, and nothing refuses I/O
reachable from a pure phase body since `no-io-in-phase-bodies` left with `Cell.vocabulary` (#423).

## Known bounds of the make-boundary selector (history)

Until the Stryker fork left this repository (#429), the `workflow-make-boundary` mutation ignorer selected
the mutation population from this boundary; no mutation config here uses it now. It resolved named, aliased, and namespace imports whose source is the
literal `@systemfsoftware/effect-cell-types` module specifier, and follows same-file module-scope
function references. It does not follow re-export chains: a local module that re-exports `Workflow` and
a call site importing from that local module are outside the boundary, and the mutation population
shrinks accordingly — the re-export prohibition is a convention this records rather than a gate. The
`WorkflowBrand` is a phantom: it refuses accidents (a bare function handed to `Cell.decide`), not
adversaries — any legitimately branded value can donate the phantom by intersection, which is the
documented strength of every phantom mark (`phantom-marks-are-donatable.md`).

The ignorer keyed on the `Workflow.make` boundary: `make` is the sole workflow constructor, declaring its schemas and decider options. `@systemfsoftware/oxlint-make-boundary` still mirrors its constants for the lint rules above.
