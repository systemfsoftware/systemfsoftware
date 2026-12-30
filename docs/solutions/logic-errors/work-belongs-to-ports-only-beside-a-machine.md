---
title: A machine-only port rule refused legal code in every file without a machine
category: logic-errors
module: oxlint-plugin-dmmf-workflow
date: 2026-12-29
problem_type: logic_error
component: lint_plugin_delivery
severity: high
symptoms:
  - "`work-belongs-to-ports` refuses `fetch`, timers, promise wrappers and waits in a plain production file that uses no machine"
  - "a `Context.Service` whose layer uses `tryPromise` with a typed error cannot pass lint although the code is correct"
root_cause: rule_scope
resolution_type: code_fix
tags:
  - oxlint
  - lint-plugin
  - effect-machine
  - rule-scope
---

# A Machine-Only Port Rule Refused Legal Code In Every File Without A Machine

## Problem

`work-belongs-to-ports` refused `Effect.tryPromise`, `Effect.promise`, `Effect.callback`, waits, retries, timeouts, `fetch` and timers in every production file unless the code sat in the layer of a same-file `Machine.Service`. A `Machine.Service` can only be called by a running machine, so a program that uses no machine had no legal way to do outside work or wait. A plain `Context.Service` whose layer uses `acquireRelease` and `tryPromise` with a typed error is correct code, and the rule refused it.

## The wrong assumption

The rule treated "outside work belongs in a port" as a file-independent obligation. The obligation only means something where a machine will run the port: for a controlled machine, every wait and outside call must be visible to the machine's timeout and cancellation. The types already stop a machine from doing outside work except through a `Machine.Service`; a file with no machine has no machine boundary to guard.

## The rule

Determine whether the file uses `Machine` from `@systemfsoftware/effect-machine` by resolving a value reference through the import, the way the rule resolves every origin, not by filename or local spelling.

- A file whose value reference resolves to `Machine` keeps every check: `fetch`, timers, promise wrappers, waits, retries and timeouts are refused unless they sit in the layer of a same-file `Machine.Service` or a private helper only that layer reaches, and `Effect.run*` is refused.
- Every other production file is refused `Effect.run*` alone. Promise wrappers, `fetch`, timers and waits pass.
- A type-only import, or a reference in a type position, does not count as use. Test files and folders, and packages declaring a testing role, stay exempt.

## How To Spot It

- A rule demands a container the same file never provides: a layer of a `Machine.Service`, a state machine, or another same-file declaration.
- The message tells the author to move code into that container, and the file has only a type annotation or a type-only import of the type that names it.
- Legal code with no use of the owning construct is refused, while the types of that construct already forbid the bypass the rule means to catch.

## Why This Matters

An obligation that cannot be satisfied in a file without a machine is not a stricter boundary; it pushes legal code out of the linter's reach or forces a meaningless machine into a one-shot program. Scope a rule by what makes its obligation meaningful, and read that precondition from the semantic construct itself (here the resolved import of `Machine`) rather than from a filename.

## What Would Have Caught It

A rule case for a file with no machine asserting that a promise wrapper, `fetch`, timer and wait all pass while `Effect.run*` is still refused; a case for a type-only `Machine` import with the same result; and a machine-using case for each escape, so the checks stay covered where the obligation applies.
