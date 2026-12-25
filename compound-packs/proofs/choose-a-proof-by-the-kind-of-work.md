---
title: Work that must lose nothing, share something scarce or compute money or access over endless inputs starts in Bend; every other rule stays in the repository's own language
applies_when:
  - splitting, chunking, batching, merging, deduplicating or reordering items where none may be dropped, duplicated or counted twice
  - handing out slots, locks, leases, runners or capacity to workers or jobs that compete for them
  - scheduling concurrent work that must never deadlock, starve or grant the same thing twice
  - computing a price, charge, balance, credit, refund, quota or permission from several inputs that combine
  - planning a gate, limit or eligibility check whose wrong answer would spend money, open access, lose data or let a change through unseen
  - choosing the language for a new decision rule, or how its correctness will be shown
  - reviewing a plan or change that adds one of these rules and does not say how it is known to hold for every input
  - reviewing a new LAWS.bend or PROOF.bend file
tags: [proofs, bend, planning, review, conservation, scheduling, concurrency, pricing, permissions]
---

Bend is a language whose compiler checks proofs, so a law can cover every list, order or history, which no set of tests can. Three kinds of work start in Bend by default:

- **Nothing lost:** items are split, batched, merged or reordered, and none may be lost, duplicated or counted twice.
- **Shared and scarce:** workers compete for slots, locks or leases, and nothing may deadlock, starve or be granted twice.
- **Money and access:** a price, balance, quota or permission is computed from inputs too many to list, and a rule must hold for all of them.

Work of those kinds still stays in the repository's own language when one of these is true:

- for money and access only, the whole rule is a single comparison, formula or lookup with no multi-step combination or cap. A running total checked against one limit counts as one comparison; multi-step charges, credits, promotions and caps still start in Bend;
- a wrong answer would do no harm, or the person it affects would see it at once;
- nothing in use will call it.

Judge the rule, not the length of its law. Code that splits, merges or orders a list is never one comparison, even when its law is one short line such as "the parts add up to the whole".

Three things are not reasons. "Bend is not set up in this repository" only means that setting it up is the plan's first step. "Tests cover it" is not enough, property tests included: they sample the inputs, and these rules must hold for all of them. "A runtime check catches it" turns a wrong answer into a crash, not into a right answer.

Never start in Bend: retry limits, backoff, thresholds, path rules, allowlists, status labels, formatting and plain IO. A plan for these says nothing about proof, not even that none is needed.

A plan that contains one of the three kinds records the choice as a decision, one line for each rule: proved in Bend, with the law that must hold for every input; or not proved, with the reason from the list above and the type or test that settles it. A rule proved in Bend has its laws drafted and frozen before its code, with the session's law-drafting skill when it has one, and only the pure rule is in Bend: IO stays in the host language and calls the compiled rule.

A review raises a rule of the three kinds with no such line, a "not proved" line with no concrete reason, and a proof whose laws only restate fixed values, which a test or an exhaustive match already covers. The author answers; the finding does not block the merge by itself.

A repository whose own instructions ask for Bend on more kinds of work keeps that rule.

```
WRONG  Split the upload into chunks; unit tests cover 0, 1 and 10 files.
RIGHT  Chunking is proved in Bend: for every list of files and every chunk size, the chunks joined in order are the original list.
WRONG  Chunking is not proved: its law is one comparison, the chunk sizes add up to the file count.
RIGHT  The spending limit is not proved: it compares one total with one limit, and a test at the limit settles it.
WRONG  Prove the retry count: "attempt 3 retries, attempt 4 stops" is a table of fixed values.
```
