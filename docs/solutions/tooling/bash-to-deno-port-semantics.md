---
title: Bash-to-Deno hook ports must preserve set -e and expansion semantics
date: 2026-08-30
last_updated: 2026-12-18
category: tooling
module: worktrunk hooks
problem_type: best_practice
component: tooling
severity: high
applies_when:
  - Porting bash lifecycle hooks to Deno TypeScript
  - Verifying a port preserves observable behavior against the original
tags: [bash-port, set-e, exit-code, glob, deno]
---

# Bash-to-Deno hook ports must preserve set -e and expansion semantics

## Context

Porting the worktrunk lifecycle hooks from bash to Deno exposed silent-behavior gaps that a line-by-line translation misses. The shell supplies surrounding semantics around every command: failure aborts, glob matching, parameter-expansion pass rules, template resolution, and filesystem syscalls. A port can run every command and still return the wrong success, match no files, or derive different names.

## Guidance

### Wrong assumption

The translation was assumed to preserve the hook contract because each command and its arguments were preserved. It does not. The shell supplies behavior outside the command text:

- `set -e` turns a non-zero child status into a hook abort; a port that awaits the child and logs its failure still returns success.
- Shell globs match a set of paths; escaping glob metacharacters into a regex changes the matched set. `[` becomes a literal, so `[0-9]*-*.md` matches nothing.
- Bash `${x//--/-}` replaces non-overlapping occurrences once: `a---b` becomes `a--b`. A regex such as `/--+/g` collapses the run to `a-b`, so sanitized socket paths or instance names diverge.
- Template variables are caller contracts. `wt.toml` exposes `{{ primary_worktree_path }}`, not an abbreviated `{{ primary_path }}`; an undefined key aborts expansion at runtime.
- Filesystem semantics are runtime facts, not documentation facts. On Deno 2.9, removing a symlink removes the link and keeps the target, contrary to older issue claims.

### How to spot it

- A hook returns success after a child install or build command fails, letting the caller continue on broken state.
- A ported glob matches no files even though the original shell glob matched files.
- Sanitized names with repeated delimiters produce different paths than the shell version.
- A template variable name was inferred rather than checked against the caller's documented configuration.
- A symlink or file operation relies on an issue tracker instead of the target runtime's behavior.

### What would have caught it

- Exit-status parity: a failing child command must reach the hook caller as a non-zero exit, not a logged message and a successful return.
- Matched-set parity: derive regex and glob behavior from the original glob's matched set and compare both hooks on representative filenames, including character classes.
- Single-pass parity: preserve non-overlapping replacement semantics and compare derived names for repeated delimiters.
- Caller-config parity: validate every template key against the caller's documented variables before using it.
- Runtime check: test symlink removal and other filesystem operations on the exact runtime that runs the hook; never trust an issue report over a direct observation.

## Why This Matters

A hook runs as a worktree lifecycle callback. A false success lets a merge or start continue with broken dependencies; mismatched globs silently skip work; divergent name sanitization produces dead sockets that fail far from their cause.

## When to Apply

- Any bash-to-TypeScript or bash-to-Deno port reviewed for behavioral parity.
- Hooks whose failure must block the caller, such as pre-merge and post-start install or build callbacks.
