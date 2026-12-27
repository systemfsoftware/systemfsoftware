---
"@systemfsoftware/module-check": minor
"@systemfsoftware/effect-machine": minor
---

The module check now accepts a decision's `decide` as the `subject` of a property in a test file: `it.prop(name, { of, subject: decision.decide }, predicate)`. It used to refuse this, so a decision in a checked package could be tested by examples but not by properties. Every other use of `decide` as a value is still refused, in test files and in production code.
