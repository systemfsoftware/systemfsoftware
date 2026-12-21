---
title: A requirements contract is not an implementation plan
date: 2026-12-21
category: documentation-gaps
module: compound-engineering planning
problem_type: documentation_gap
component: documentation
severity: high
applies_when:
  - authoring or deepening a technical plan
  - classifying a planning artifact before review or implementation handoff
  - independent reviewers have converged on the required behavior
tags:
  - requirements
  - implementation-planning
  - artifact-classification
  - handoff
---

# A requirements contract is not an implementation plan

## Context

A detailed contract can contain requirements, public behavior, acceptance examples and a test matrix while still leaving an executor to invent the implementation sequence. The wrong assumption is that adding more normative detail, or obtaining another independent derivation of the same behavior, eventually turns that contract into a plan.

It does not. Requirements convergence and implementation readiness are different properties.

## Guidance

Classify the artifact by its content, never by its location, filename, readiness label or the amount of detail it contains.

A requirements contract states **what must be true** and which examples demonstrate it. An implementation plan additionally states **how the work will be carried out**: named units, their dependencies and sequence, the surfaces each unit owns, the proof each unit must produce, and the integration-level Definition of Done.

Before calling an artifact implementation-ready, ask what its reader still has to decide:

- What is built first, and what can proceed independently?
- Which unit owns each requirement and acceptance example?
- Where does each change belong, and which changes must land together?
- What proves each unit, and what proves their integration?

If those answers are absent, the artifact is requirements-only. Do not offer an implementation handoff; enrich it into a plan first.

Once independent readers agree on the architecture and observable behavior, stop re-deriving the requirements. Write the missing implementation units. Further review of names, internal representations or equivalent mechanisms cannot supply sequencing, ownership or integration decisions.

## Why This Matters

Treating a requirements contract as a plan creates a review loop that can appear rigorous while implementation never starts. Each pass finds another behavioral ambiguity to polish, while dependency ordering, ownership and delivery integration remain unexamined.

The content-shape check catches this earlier than another behavioral review: an artifact with no implementation units cannot guide execution, no matter how complete its requirements appear.

## When to Apply

- At the start of planning, to choose requirements enrichment versus implementation planning.
- Before document review, so reviewers assess the artifact that actually exists.
- Before implementation handoff, so the executor receives units rather than a second planning problem.
- Whenever repeated reviews converge on behavior but produce no executable next step.

## Examples

**Requirements-only:** a document enumerates rules and acceptance examples, including precise APIs and expected tests, but contains no unit that owns their implementation or orders the work.

**Implementation-ready:** the same behavioral contract is preserved, while every rule and acceptance example is reachable from a named unit with dependencies, owned surfaces and proof, and a separate integration definition determines when the whole change is done.

The distinction is the presence of executable planning, not the number or precision of the requirements.

## Related

- `docs/solutions/conventions/state-a-claims-epistemic-status.md` — distinguish what an artifact establishes from what remains undecided.
