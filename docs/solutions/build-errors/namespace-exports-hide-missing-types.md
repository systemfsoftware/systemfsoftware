---
title: "A green API check proves nothing about the members of a namespace export"
date: 2027-01-01
category: build-errors
module: effect-machine
problem_type: build_error
component: tooling
symptoms:
  - "A consumer cannot write down a type that a public signature names"
  - "The API report shows `export namespace Domain { export { ... } }` with names and no signatures"
  - "A member's signature changes and the API report does not"
root_cause: config_error
resolution_type: config_change
severity: medium
tags:
  - api-extractor
  - api-report
  - namespace-exports
---

# A green API check proves nothing about the members of a namespace export

## The wrong belief

`ae-forgotten-export` was set to `error`, so a green build was read as "every type our public API names can be imported". It is true only for plain exports. For `export * as Name`, `@microsoft/api-extractor` lists the member names and never reads their signatures, so the error cannot fire there. A package that exports only namespaces is not checked at all.

A second belief hid the first. The package had been cleaned once with a checker that does read members (#1539), and that was taken to mean it would stay clean. The gate still ran the other checker, so the next three merges added about 50 unimportable types with a green build.

## How to spot it

Open the report, not the exit code. If a part of the API appears as a list of names, nothing about its signatures is checked. A change to a public signature that leaves the report untouched says the same.

## What would have caught it

Putting the stricter checker in the gate in the same change that made the package pass it. A cleanup whose checker does not run on every merge holds only until the next one.

A planted failure would also have shown it: name an unexported type in a namespace member once and see whether the gate turns red, before trusting its green.
