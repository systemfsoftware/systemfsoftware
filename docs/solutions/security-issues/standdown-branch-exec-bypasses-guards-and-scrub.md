---
title: A wrapper's stand-down branch execs past the guards and the scrub
date: "2026-12-13"
category: security-issues
module: packages.dprint / packages.dprint-unwrapped (dprint-fork input)
problem_type: security_issue
component: tooling
severity: high
symptoms:
  - "A formatter plugin reads every secret in the caller's environment when the wrapper stands down to an outer sandbox"
  - "Unsafe paths the wrapper refuses on its sandboxed branch run unchecked on the stand-down branch"
  - "The conformance suite passes while asserting the leaked secret as the expected value"
root_cause: missing_validation
resolution_type: dependency_update
tags: [sandbox, bubblewrap, stand-down, env-scrub, nix, dprint]
---

# A wrapper's stand-down branch execs past the guards and the scrub

## Problem

A wrapper with two branches — confine it here (bubblewrap), or stand down
because an outer sandbox already confines it — tends to put its guards and
environment scrubbing on the branch that does the confining. The other
branch then exits with a bare `exec` of the payload under the caller's full
ambient environment: every token in the environment is visible to the tool
and to whatever it loads, and the path guards that refuse unsafe inputs on
the confined branch never run.

## Root cause

The wrong assumption is that an already-confined caller needs no scrubbing:
"the outer sandbox confines us" was treated as a licence to skip both the
guards and the environment allowlist. Confinement and secrecy are different
properties — the outer sandbox restricts what the process may do, not what
it may read from its own inherited environment. A second instance of the
same shape: a fix applied to the consumers in one sweep list was read as
fixed everywhere, while consumers outside that list kept the old wrapper.

## How to spot it

Enumerate every path in the wrapper that reaches an `exec` of the payload.
Each path must pass the same guards and the same scrub point; a branch
selected by an "already confined" signal is exactly where scrubbing gets
skipped, so trace that path first. Then read the test suite's expected
values on that path: an assertion that expects the secret to be present is
the defect codified as the oracle, not evidence of correct behaviour.

## What would have caught it

A conformance leg for the stand-down path itself, with a secret sentinel in
the environment asserting the sentinel arrives empty, plus equality of the
observed environment key set against the allowlist — not sampled keys. A
suite that instead asserts the leaked secret as expected output passes
while the leak ships.
