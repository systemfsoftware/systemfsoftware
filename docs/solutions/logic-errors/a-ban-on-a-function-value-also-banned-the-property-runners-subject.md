---
title: A ban on passing a decision as a value also banned property tests of it
category: logic-errors
module: module-check
date: 2026-12-26
problem_type: logic_error
component: lint_plugin_delivery
severity: medium
symptoms:
  - "a property test fails the module check with `decision x.decide is used as a value`"
  - "a package that adopts the check has example tests of its decisions and no property tests"
root_cause: logic_error
resolution_type: code_fix
tags:
  - module-check
  - property-testing
  - workflow
  - lint
---

# A Ban On Passing A Decision As A Value Also Banned Property Tests Of It

## Problem

The module check refuses a decision used as a value, so that production code calls it in one shape only. In test files it allowed a direct call, `x.decide(command)`. A property runner doesn't call the decision in the test's text: it takes `x.decide` as its `subject` and calls it with drawn values. That is a function passed as a value, so the check refused it.

## The wrong assumption

"Tests may call it directly" was read as "tests are covered". Only example tests are written that way. The accepted fixtures held direct calls and no property, so the suite was green while a whole kind of test was impossible.

The refusal looks like a mistake in the test, and its fix text asks for a direct call. The easy way to satisfy it is to turn the property into a few examples. Nothing fails after that, and the decision is tested less than before.

## How to spot it

- A checked package has `*.workflow.test.ts` files and no `*.workflow.property.test.ts`.
- A change deletes a property test in the same commit that turns the check on.

## Two checks held the same ban

The `workflow-property-subject` lint rule refused the same line for its own reason, and was fixed first. The module check still refused it, and nobody saw that until a property was written in a package running both.

## Prevention

- A rule that bans a function used as a value needs an accepted fixture for every way a test hands that function over: a direct call and a property's `subject`.
- When one check is relaxed for a shape, write that shape in a package that runs every check, and run them all.
- When a check refuses a stronger test than the one it accepts, the check is wrong. Fix it before weakening the test.
