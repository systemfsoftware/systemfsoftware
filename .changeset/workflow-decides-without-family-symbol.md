---
"@systemfsoftware/effect-machine": major
---

`Workflow.make` no longer asks decision outcome classes to share a family symbol (`UnsharedTypeId` and its shared-symbol-key check are removed), so `Schema.TaggedClass` or `Schema.TaggedStruct` variants compile without any `Symbol.for` family field. Instead, when `error` is `Schema.Never`, a decision with exactly two outcomes must give both outcomes fields of their own: two fieldless outcomes fail with `TwoEmptyOutcomes` (write a function that returns a boolean), and one fieldless outcome beside a filled one fails with `OneEmptyOutcome` (return an `Option`, or move the refusal to a typed error). Only fields declared on the variant count (`_tag`, the nominal class `brand` key and symbol-keyed fields are ignored); event lists (`Schema.Array`) remain lists of events and are not judged by the exclusive-choice law. Typed-error workflows, three-or-more-outcome decisions and decisions whose variants all carry fields are unchanged.
