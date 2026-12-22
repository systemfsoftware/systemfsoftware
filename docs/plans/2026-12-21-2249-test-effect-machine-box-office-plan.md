---
title: Box Office Stress Test - Plan
type: test
date: 2026-12-21
topic: effect-machine-box-office
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Box Office Stress Test - Plan

## Goal Capsule

- **Objective:** Anyone can run one command and see whether a ticket sale built on `@systemfsoftware/effect-machine` keeps buyers' money and seats correct while its processes are killed, its payments misbehave and new versions are deployed.
- **Means:** A small box office application in `packages/effect-machine/examples/`, delivered as a pull request stacked on the one that adds the package.
- **Product authority:** This plan covers the application, the faults it runs under and the audit that judges it. Fixing the package is separate work.
- **Open blockers:** None.

---

## Product Contract

### Summary

A box office sells the seats of one show. Buyers hold a seat, pay, cancel and get refunds while the test kills workers, delays and drops payment replies, and deploys a new version. A separate audit then compares the payment provider's own records with the tickets and with what each buyer was told.

### Problem Frame

The package's tests show that its parts behave as designed. They were written alongside the package, and they check its steps, not a buyer's money.

Five situations were run against the built package before this plan was written. Four of them ended badly, and typecheck and lint had no complaint about the first one, because it is the README's own example.

| Situation                                                            | Result                                                           |
| -------------------------------------------------------------------- | ---------------------------------------------------------------- |
| The charge succeeds and its reply comes after the deadline           | The run ends `Unpaid`, and the provider holds one charge         |
| A reply is lost and `decide` asks for the charge again               | The provider receives two different keys, so it can charge twice |
| A cancellation arrives and the process dies before the step is saved | The cancellation is lost, and the order ends paid                |
| A new version starts while an order is in flight                     | The saved step is refused, and the order cannot continue         |
| A timer is set for 40 days away                                      | It did not fire early; whether it fires on time is not shown     |

### Key Decisions

- **The verdict is fixed before the code.** Changing a rule after seeing a result would make the result worthless. Governs R14, R15, R16.
- **The judge never reads the machine.** A package that reports its own success proves nothing. Governs R10, R11.
- **Two builds of the same sale.** The first shows what a user gets from the README. The second shows whether the package can do the job when the user knows its traps. Governs R12, R13.
- **Aimed kills before random ones.** Random timing can miss the moments that lose money, so each of those moments is hit on purpose first. Governs R16.
- **The package stays as it is.** A test that repairs its subject while running hides the finding. Governs R17.
- **A box office rather than a bank transfer.** It has limited stock, a human who changes their mind, a deadline and an undo, and those are the four things a machine claims to handle.

### Actors

- A1. Buyer: holds a seat, pays, may cancel, and is told how the order ended.
- A2. Box office worker: a process that runs orders. At least two run at once.
- A3. Payment provider: a separate process with its own records. It honours idempotency keys and can refund.
- A4. Fault driver: kills workers, misbehaves as the provider and deploys new versions.
- A5. Audit: reads the records after the faults stop, and judges.

### Requirements

**The sale**

- R1. A buyer can hold one free seat for a limited time.
- R2. An order ends as exactly one of: ticket issued, declined, expired or cancelled. Issuing the ticket is a write of its own, after the charge.
- R3. A buyer can cancel at any time, including while no worker is running. A cancellation counts as accepted when it is recorded before the ticket is.
- R4. A buyer whose money was taken without a ticket being issued gets it all back.
- R5. A newly started worker finds and finishes the orders a dead worker left, given only where the records are.

**The faults**

- R6. Workers are killed with SIGKILL while an order has an unanswered request at the provider or an unfinished saved step.
- R7. The provider sometimes takes the money and answers late, takes it and never answers, declines, or is unreachable. It is reachable again when the faults stop.
- R8. Two workers sometimes run the same order at once, and the fault driver records each time.
- R9. A new version of the order flow is deployed while orders have a charge in flight.

**The audit**

- R10. The audit judges from the provider's records, the tickets, the recorded cancellations and what each buyer was told. It imports nothing from the package.
- R11. The audit reports each order that breaks one of these rules:
  - An order with a ticket has exactly one completed charge and no refund.
  - An order without a ticket has completed charges and refunds that add up to zero.
  - An order whose cancellation was accepted has no ticket.
  - What the buyer was told matches the records.
  - Every order has ended within two minutes after the faults stop. No hold lasts longer than that.
- R20. The audit also reports any seat with two tickets, on its own line and outside the verdict, because the package does not claim to coordinate separate orders.

**The two builds**

- R12. The first build uses only what the package's README teaches. It has no stored inbox for cancellations, no repair process and no idempotency keys of its own, and it passes typecheck and lint with no rule disabled.
- R13. In the second build one machine still makes every decision about an order, and nothing else may change an order. Within that, it may add a stored inbox, a way to find unfinished orders, handling for old versions and its own retry rules.
- R21. For the second build the report lists each rule in R11 that needed the user's own code, that code's line count, and whether the package helped or had to be worked around.

**The verdict**

- R14. The report gives each build one verdict: `BROKEN` with at least one broken rule, `NOT TESTED` with none but R16 not met, or `HOLDS`.
- R15. For each broken rule the report shows one order from start to end, with its charges, refunds and ticket. Its saved steps are added after the verdict, for debugging only.
- R16. A verdict of `HOLDS` needs both of these:
  - Every one of these moments was hit on purpose and confirmed from the records: after a step is saved and before its request is sent; after the provider takes the money and before the answer is saved; between the charge and the ticket; a cancellation during a charge; a deploy during a charge.
  - At least 200 further orders ran with random faults, and each fault in R6 to R9 hit at least 20 of them.
- R22. The report marks each broken rule as either a limit the README states or one it does not state. The mark never changes the verdict.

**Fairness**

- R17. The stacked pull request changes nothing in the package's source, its lint rules or its README.
- R18. The application adds no third-party dependency.
- R19. One command runs both builds on a developer's machine in under ten minutes. It exits non-zero when the second build is `BROKEN` or either build is `NOT TESTED`. A `BROKEN` first build is printed as plainly as the second but does not fail the command.

### Key Flows

- F1. An ordinary sale
  - **Trigger:** A1 asks for a free seat.
  - **Actors:** A1, A2, A3
  - **Steps:** The seat is held; the charge is made; the ticket is issued; the buyer is told.
  - **Covered by:** R1, R2
- F2. The buyer gives up while the charge is running
  - **Trigger:** A1 cancels, or the hold expires, after the provider was asked for the money.
  - **Actors:** A1, A2, A3
  - **Steps:** The order learns whether the money was taken; it refunds if so; the seat is free again; the buyer is told.
  - **Covered by:** R3, R4
- F3. A worker dies
  - **Trigger:** A4 kills a worker during an order.
  - **Actors:** A2, A3, A4
  - **Steps:** Another worker finds the order and carries on; the provider sees no second charge.
  - **Covered by:** R5, R6
- F4. The audit
  - **Trigger:** The faults stop.
  - **Actors:** A5
  - **Steps:** The remaining orders finish or run out of time; the audit reads the records; it prints both verdicts.
  - **Covered by:** R10, R11, R14, R15, R16, R20, R22

### Acceptance Examples

- AE1. **Covers R4, R11.** Given a hold that expires in 100 ms and a provider that takes the money at once and answers after 400 ms, when the order ends without a ticket, then the provider's records show a full refund.
- AE2. **Covers R7, R11.** Given a provider that takes the money and never answers, when the order is tried again, then the provider's records show one completed charge.
- AE3. **Covers R3, R11.** Given a cancellation that was accepted and a worker killed immediately afterwards, when another worker takes over, then no ticket is issued.
- AE4. **Covers R9, R11.** Given an order whose charge was sent by the old version, when only the new version is running, then the order still ends and the money is accounted for.
- AE5. **Covers R14, R16.** Given a run in which no deploy happened during a charge, when the audit finds no broken rule, then the verdict is `NOT TESTED`.
- AE6. **Covers R2, R6, R11.** Given a worker killed after the charge completed and before the ticket was issued, when another worker takes over, then the buyer has one charge and one ticket, or no ticket and a full refund.

### Success Criteria

- The four bad results in the Problem Frame appear in the first build's report. If one does not, the report explains why the situation differs, because an audit that misses a known failure cannot be trusted.
- A reader who has never seen the package can say from the report alone whether it held.
- The list in R21 answers whether the package carries the hard part or leaves it to the user.

### Scope Boundaries

Deferred for later:

- Fixing the package or its README. Each broken rule becomes its own change on the pull request below this one.
- The same sale in plain Effect with a database table, to judge whether the package is worth its size. This plan answers only whether it works.
- A web page for buyers, more than one show, and seat maps.
- Workers on several computers, or a network split between them.
- Measuring throughput.
- Proving that a timer weeks away fires on time.

### Dependencies / Assumptions

- The pull request that adds `effect-machine` stays open below this one. If the package's public API changes there, the application follows it.
- Node's built-in SQLite holds the seats, tickets, cancellations and saved steps. It gives several processes one safe conditional write and survives SIGKILL, with no new dependency.
- The provider honours idempotency keys, as real ones do. A provider that ignores them is a limit the package already states.
- A seed chooses which orders meet which fault, so a run can be repeated closely. Process timing still varies, so an exact replay is not promised.

### Outstanding Questions

Deferred to Planning:

- How does the run fit continuous integration? The aimed kills in R16 should be runnable without the random orders.

### Sources / Research

- `packages/effect-machine/examples/pay-order.ts`: ends as `late` when the deadline wins, without learning whether the charge went through.
- `packages/effect-machine/src/internal/vendor-bridge.ts`, `positionAfter`: a command asked for again after it answered gets a key with the new revision in it.
- `packages/effect-machine/src/internal/runtime.ts`: outside events are read into memory with no way to confirm them, and a saved step with another version is refused.
- `packages/effect-machine/src/Store.ts`: a store can load and save one id. It cannot list unfinished ones, which R5 needs.
- `packages/effect-machine/README.md`: states that events are not saved and that a step saved by another version is refused. It does not warn that a deadline can beat a completed charge, or that asking again uses a new key.
- `packages/effect-machine/tests/process-death.test.ts`: the existing kill test, with one order and a provider that never answers.
