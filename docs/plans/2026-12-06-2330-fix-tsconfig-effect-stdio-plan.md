---
title: Allow effect/Stdio in the Effect tsconfig presets - Plan
type: fix
date: 2026-12-06
topic: tsconfig-effect-stdio
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Allow effect/Stdio in the Effect tsconfig presets - Plan

## Goal Capsule

- **Objective:** A package that extends `@systemfsoftware/tsconfig/effect` or `@systemfsoftware/tsconfig/effect/entrypoint` and reads standard input or output through `effect`'s `Stdio` gets no `unstableApiUsage` diagnostic.
- **Means:** add `effect/Stdio` to `allowedUnstableApis` in both preset files, and ship the patch release the change earns.
- **Authority:** owner ruling, 2026-12-06, on agent-harness PR #72: consumers inherit the preset ("inherits the preset"), so no consumer adds its own `plugins` entry.
- **Stop conditions:** stop and report if `effect/Stdio` is not the key `@effect/tsgo` 0.74's `unstableApiUsage` matches for `Stdio` imported from the `effect` barrel (for example, it matches by a symbol path). Do not add any other module to make a diagnostic pass.

## Product Contract

### Summary

Effect 4 marks the `Stdio` module `@stability unstable`. The presets' approved list names the other Effect 4 platform modules (`effect/FileSystem`, `effect/Path`, `effect/PlatformError`) but not `effect/Stdio`. Every CLI that reads stdin or writes stdout through Effect gets the diagnostic.

### Problem Frame

- `packages/toolchain/tsconfig/effect.json` and `effect-entrypoint.json` list `allowedUnstableApis` (effect.json lines 194–220 on `origin/main` at the time of writing). `effect/Stdio` is not in either.
- In `tsconfig`, a `plugins` array in an extending config replaces the parent's array. A consumer that adds `effect/Stdio` itself has to restate the whole `@effect/language-service` entry: its rule table and its list. That is the per-package drift the owner ruled out.
- Effect 4.1.7's module-level `@stability unstable` modules are Arbitrary, ByteSize, Bytes, ChannelSchema, ErrorReporter, ExecutionPlan, FileSystem, Graph, HashRing, LayerMap, LayerRef, Newtype, PartitionedSemaphore, Path, PlatformError, Rational, SemVerRange, SemVer, Stdio, Terminal, TxChunk, and Version. This list comes from scanning each `node_modules/effect/src/*.ts` header.
- Fleet use on `origin/main` (2026-12-06; barrel `import { … } from 'effect'` and `effect/<Module>` subpaths) of the modules the presets do not list: `Stdio` in agent-harness (11 files) and stryker-js-effect (18 files). younna-ai and systemfsoftware import none. No other unlisted unstable module is imported.

### Requirements

- R1. Both `effect.json` and `effect-entrypoint.json` list `effect/Stdio` in `allowedUnstableApis`, next to the other platform modules.
- R2. A `.changeset/` intent releases `@systemfsoftware/tsconfig` as a `patch`. Its body is the consumer-observable fact: "The Effect presets allow `effect/Stdio`." Any further intents follow from `changeset-management check` (`.changeset/README.md`: an edit to a shared tsconfig file can re-hash every package). Add exactly the intents that check names, at the bump the README rules give.

### Success Criteria

- A probe file in a package that extends the `effect` preset, `import { Stdio } from 'effect'; export const s = Stdio.Stdio`, gets no `unstableApiUsage` diagnostic from that package's `typecheck`. The same probe on `origin/main` does get it. This red-then-green probe is recorded in the PR body and then deleted, not committed.
- `pnpm --filter @systemfsoftware/tsconfig test` passes, and the pre-push gate is green.

### Scope Boundaries

- No other module is added. Terminal and the other unlisted unstable modules are not imported anywhere in the fleet; add each one when a consumer first imports it.
- No consumer repository changes. agent-harness and stryker-js-effect pick this up through their catalog bump.
- No new test. `tests/effect-rules.test.ts` covers the rule table, and the list is plain data that `@effect/tsgo` reads. The probe above is the evidence (TEST-1: add a test only for runtime behaviour the compiler cannot show).

## Implementation Units

### PR1: Allow effect/Stdio in both Effect presets

#### U1. Add effect/Stdio to the presets and release them

- **Files:** `packages/toolchain/tsconfig/effect.json`, `packages/toolchain/tsconfig/effect-entrypoint.json`, one or more `.changeset/*.md` intents.
- **Approach:** insert `"effect/Stdio"` after `"effect/PlatformError"` in both lists. Run `pnpm change --bump patch --summary "The Effect presets allow \`effect/Stdio\`." @systemfsoftware/tsconfig`, then the changeset check against`origin/main`, and add the intents it names.
- **Verification:** run the red/green probe from Success Criteria in one package that extends the preset (via `nix develop`), and run the package's tests. The commit subject is `fix(tsconfig): allow effect/Stdio in the Effect presets`. Commit type `fix` is allowed because the change alters what consumers' typecheck reports, so it is not config-only under REPO-C2.
