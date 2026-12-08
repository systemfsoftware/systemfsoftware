---
title: Prove pure logic with compile-time constraints, existing tools and outcome tests, not a new custom check
applies_when:
  - deciding how to prove pure decision logic or a workflow
  - adding a custom check, validator or gate for logic a type or an existing tool can prove
  - writing a unit test for a pure core
  - reviewing a pull request that adds a check of its own
tags: [testing, types, property-tests, gates]
---

Prefer compile-time constraints, existing tools and pure-core property or outcome tests over new custom checks. A new
gate tests the underlying failure mode, never names, strings or positions, and its PR records a red-then-green proof.
Unit tests never perform IO.
