---
title: A sandboxed wrapper verified on the dev host cannot start where user namespaces are denied
date: "2026-12-13"
category: build-errors
module: packages.dprint / packages.dprint-unwrapped (dprint-fork flake input)
problem_type: build_error
component: tooling
severity: high
symptoms:
  - "CI fails at the format check with a uid-map permission error before any file is checked"
  - "The same wrapper passes locally and in the fork's own CI"
  - "The failure is total: the tool refuses to start, so no check runs at all"
root_cause: config_error
resolution_type: config_change
tags: [sandbox, bubblewrap, user-namespaces, apparmor, ci, nix, dprint]
---

# A sandboxed wrapper verified on the dev host cannot start where user namespaces are denied

## Problem

A formatter gains a sandboxed wrapper: the dev shell puts the confined
binary on PATH, and every check passes on the machines that run it daily.
Wired into CI unchanged, the first run fails before checking anything —
setting up the confinement's uid map is refused by kernel policy on the
CI runner, and because the wrapper fails closed, the tool never starts.

## Root cause

The wrong assumption is that "the wrapper works" is a property of the
wrapper. Whether unprivileged user namespaces may start is a property of
the host kernel's policy, and it differs by environment class: a dev
workstation (or a self-hosted runner fleet) permits them, while
GitHub-hosted runners deny them under AppArmor. A launch path verified in
only one of those classes carries an unexamined dependency on the other
class sharing the same policy.

## How to spot it

For any tool whose launch depends on a host facility — user namespaces,
a display server, a device, a sysctl — name the facility and ask which
environment classes the launch was actually exercised in. "Passes locally"
covers one class. The CI runner class is a different kernel policy, a
different filesystem, and often a different init; a wrapper that fails
closed turns that difference into a hard startup failure rather than a
degraded run, which is correct behaviour for the wrapper and a pipeline
outage for everyone who assumed it would start.

## What would have caught it

One CI run of the lane that launches the wrapper — not a local run — plus
an explicit decision per environment class: where confinement cannot
start, either run on a class that permits it or launch the raw binary
deliberately, with the trade-off stated (an ephemeral CI runner holds no
host secrets to confine it from; a dev machine does).

The third option is to lift the restriction on the runner itself:
`kernel.apparmor_restrict_unprivileged_userns=0`, which this repo already
does for the gritlint lane and in `reusable-ci.yml` — on an ephemeral,
single-purpose VM that is a deliberate, scoped sysctl, and it keeps the
confined launch identical in CI and locally. What does not work
is setting the stand-down signal on a host that is not actually confined:
that trades a loud startup failure for silently unconfined execution.
