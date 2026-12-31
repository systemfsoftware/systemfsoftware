---
title: A workflow gets a property only when its input space is too large for examples, and that property ties the outcome to the command by an exact, independent expectation
applies_when:
  - deciding whether a Workflow.make decision needs a property
  - writing or reviewing a property of a Workflow.make decision
  - a workflow's property file holds only validity, idempotent, deterministic, round-trip or invariance properties
tags: [property-test, workflow, decider, postcondition, metamorphic, model]
---

Pass the workflow's `.decide` as the `subject`; it reads only its command, so a property needs no service or fake. The Effect program or machine that acts on a decision is proven by behaviour tests. Produce the value the claim is about with the `subject` parameter; never compute a decision in the predicate by calling the workflow or its helpers directly.

First check that the decision warrants a property at all (properties-state-what-the-contract-claims.md); many need only a few example tests. There is no quota per tag. A property about which tag is chosen takes its expectation from the requirement or a separate model, never from the decision's own condition written again; it covers both when the tag is chosen and when it is not, and which refusal wins where two can apply.

Compare a payload tag's exact payload by equality. A bound, prefix, substring, length, count, one sampled field or "not tag X" is only a counter-check. Draw a payload that names a position or member (the first offender, any divergence) with several candidates at varying positions, and a string predicate with near misses (for a loopback check: `127.evil.example`, `localhost`, `::1`). Draw a state carried as a command field across its whole union.

Fix a context so the claimed distinction shows: the wrong implementation that swaps the tag with its neighbour changes the asserted output. For a field the contract says the decision ignores, add an invariance property (change only that field, the decision stays equal) with a cover class per region; for a field it reads, a property that moves it across its boundary and states the new tag. When the safe answer is trivial (always refuse, always defer), require the non-trivial tag whenever its preconditions hold.

Validity, `it.law.invariant`, bound checks, `it.law.idempotent`, `it.law.deterministic` and round trips are counter-checks; none is the only property for a tag. Pair an invariance property with a postcondition or model property on the same tags, since a constant `decide` passes invariance.

```typescript
// WRONG: a constant or identity decide passes every property
it.prop(
  '∀u_AdmitUpload_∈UploadAdmission',
  { of: [AdmitUpload], subject: admitUpload.decide },
  (subject, [command]) =>
    Result.match(subject(command), { onFailure: () => false, onSuccess: (value) => Schema.is(UploadAdmission)(value) }),
)
// RIGHT: table, boundary, exact-payload and ignored-field properties
// ∀u_AdmitUpload_≡ContractTable · ∀u_AdmitUpload_→OversizedPastCap · →ReadWrite_AdmitUpload_≡AdmittedBytesDecodeToBody · ∀u_AdmitUpload_=IgnoresName
```
