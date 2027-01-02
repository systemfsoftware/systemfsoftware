---
title: A rule judged a refusal by records it never saw
category: logic-errors
module: effect-machine
date: 2027-01-02
problem_type: logic_error
component: testing_framework
severity: medium
symptoms:
  - "Check.run fails a correct domain with `does not hold after` a refused command"
  - "the story has one command and another that `is saved first`"
root_cause: logic_error
resolution_type: code_fix
tags:
  - effect-machine
  - property-testing
  - concurrency
  - optimistic-locking
---

# A Rule Judged A Refusal By Records It Never Saw

## Problem: the wrong assumption

"The records at the save are the records the decision read." That holds only for an answer that writes a record, because `Store.save` compares the version of what it writes. A refusal writes nothing, so nothing is compared, and it is rightly saved after another command has changed the record: it was true when it was read.

So an answer that writes takes its place in time at its save, and an answer that does not takes it at its read. `Check.run` used the save for both. A rule about when a refusal is right then failed on a correct domain.

## How to spot it

- A rule fails on a command that was **refused**, and the story says that another command was saved first.
- The state that the rule was shown makes the refusal look absurd, and replaying the one command alone gives another answer.

Suspect the harness before the domain when both are true.

## Solution: what would have caught it

Rules over accepted commands never show this, however many sequences are played: their writes are compared. A harness that lets commands overtake each other needs at least one rule of its own about **refusals**, such as "a till says it is shut only while it is shut", checked on a domain that is known to be right.

The general question for any log of steps: for each kind of step, which moment does it belong to, and what ties that moment to the one that was written down?
