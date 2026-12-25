# Compound Packs

A Compound Pack ingests domain knowledge into the steps of Compound Engineering at runtime. Each pack in this folder is a set of prescriptive rules that `ce-brainstorm` and `ce-plan` ground requirements and plans in, and that `ce-code-review` and `ce-doc-review` flag work against. Every constraint a pack shapes is cited as `(pack: <id>, <path within the pack>)`, so a reader can trace it to its file. A rule's text is evidence that those steps quote, not an enforcement contract: no rule here asks for a new test, gate, check or CI job, except in `page-accessibility`, whose rules are the page tests the owner asked for and each end with a `Gate:` line.

Packs are declared in `.compound-engineering/config.yaml` and are never scanned. Other repositories declare packs from this folder by git source, `ref` and `path: compound-packs`.

## Rule shape

A rule is a top-level `.md` file in a pack folder with frontmatter:

```markdown
---
title: A one-line statement of the rule
applies_when:
  - adding a page that needs server data
  - adding or changing an API endpoint consumed by the app's own pages
tags: [inertia, routes, props]
---

Always/never prose a planner or reviewer can quote.
```

- `title` and `applies_when` are required; a file without them is skipped. `tags` helps matching.
- `applies_when` is matched semantically, so write situations in the words a task would use, one per line, not topic labels.
- The body is short, prescriptive always/never prose, with at most a short WRONG/RIGHT example. A pack may add one worked-example rule file whose body is a whole, copyable set of files, so that no agent needs another repository to follow the pack. Incident narratives, history and evidence stay out of it; subfolders are storage the resolver never reads, and git history holds the rest.
- Keep rules in one pack disjoint. Where two rules share a fix, merge them; a carve-out belongs in the broader rule's text too.
- Configuration (a config value, an environment or Doppler variable, a workflow's shape, a version pin, an allowlist) gets no rule that demands a test, check or gate for it (testing pack: `configuration-gets-no-test-and-no-gate.md`).

A pack's `README.md` describes the pack. The resolver ignores it.

## Packs

| Pack                  | Holds                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------- |
| `planning`            | What a plan, research note or review cites before it scopes work                                            |
| `effect-architecture` | Use cases around pure decisions, state, caches, live instances, adapters and layers in Effect 4             |
| `controlled-machines` | When a workflow becomes a state machine, what its entries may do, and how it runs and supplies its services |
| `schema-modelling`    | When to declare a schema, invariants, states, schema kinds, wire shapes and codecs                          |
| `configuration`       | How settings are declared, redacted and reach code                                                          |
| `package-surface`     | What a package exports, and the bump a surface change takes                                                 |
| `testing`             | Behaviour tests, test seams, integration I/O, fakes, adapters, mutants, and no-test configuration           |
| `property-testing`    | What makes a property a real property                                                                       |
| `proofs`              | Which work starts in Bend, and which stays in the repository's own language                                 |
| `ui-state`            | Atoms, commands and derivations in React code                                                               |
| `ui-testing`          | Storybook journeys, the preview's two stand-ins (I/O layer, router) and queries                             |
| `page-accessibility`  | Accessibility tests of a static or island site's built pages                                                |
| `design-system`       | Building and styling UI with Astryx                                                                         |
| `screen-content`      | What screens show and say                                                                                   |
| `check-hygiene`       | What a CI check is for, and when a lint rule may be proposed and the shape it ships in                      |
| `public-repository`   | What a public repository never publishes                                                                    |
