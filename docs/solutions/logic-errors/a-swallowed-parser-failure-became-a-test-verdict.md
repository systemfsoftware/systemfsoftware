---
title: A swallowed parser failure became a verdict about every correct test
category: logic-errors
module: oxlint-plugin-test-discipline
date: 2026-12-29
problem_type: logic_error
component: lint_plugin_delivery
severity: high
symptoms:
  - "every workflow property reports its subject as untraceable or foreign although the workflow module is correct"
  - "oxc-parser's parseSync throws instead of returning a parse result"
  - "lint runs with @effect/tsgo and oxlint versions other than those @systemfsoftware/oxlint-config-recommended lists as peer dependencies"
root_cause: swallowed_exception
resolution_type: code_fix
tags:
  - oxlint
  - oxc-parser
  - error-handling
  - lint-plugin
---

# A Swallowed Parser Failure Became a Verdict About Every Correct Test

## Problem

`workflow-property-subject` asks `export-origin` which module declares a property's subject. `programOf` read the file and called `parseSync` inside one `try`, returning `undefined` for any failure. When the installed `@effect/tsgo` and `oxlint` could not start `oxc-parser` and `parseSync` threw (`parseSyncBinding is not a function`), every file looked untraceable. The rule then reported every correct workflow property as a foreign or local subject, with advice that could not fix the real failure. `scanSuppressions` called the same parser directly, so `no-inline-suppression` failed the same way.

## The wrong assumption

"An unreadable file and an unparseable file are both files the rule cannot follow" treated a broken toolchain like a file-level fact. The read failure says something about one file; a throw from the parser says the parser never started, so no verdict about any file is valid. The blanket `catch` turned a run-wide failure into a per-test finding and hid its cause.

## The rule

Only a file that cannot be read, and a file the parser reports syntax errors for, answer `undefined`. Keep the read inside its own guard, outside the parse. A parser that throws becomes one error carrying the original as its `cause`, naming `oxc-parser`, the original message, and the fix: install the `@effect/tsgo` and `oxlint` versions that `@systemfsoftware/oxlint-config-recommended` lists as peer dependencies, then run the install again. Both rules call one parser function, so the message exists once.

## How to spot it

- Correct workflow properties all report their subject as untraceable while the files are present and valid.
- The same tree lints green with newer `@effect/tsgo` and `oxlint` versions.
- A catch block wraps both file I/O and a parser call and returns the same value for both.

## What would have caught it

A unit test beside the rule hands the parser function a throwing parser and asserts one error whose `cause` is the original error and whose message names the cause and the install fix. A unit test can inject the parser as an argument to the shared parse function without adding a public package export. The error names where the versions are declared rather than copying their ranges, so a peer-dependency bump cannot make its fix stale.

## Related

- `docs/solutions/build-errors/tsgo-bump-under-ignore-scripts-leaves-patched-effecttsgo-plugin-stale.md` — another `@effect/tsgo` and `oxlint` pairing failure
