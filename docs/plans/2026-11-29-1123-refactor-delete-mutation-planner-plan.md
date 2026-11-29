---
title: Delete the Mutation Planner's Copy of Stryker - Plan
type: refactor
date: 2026-11-29
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Delete the Mutation Planner's Copy of Stryker - Plan

## Goal Capsule

- **Objective:** A Stryker bump turns a pull request's required gate red only when code in this repository stops compiling or running against the new Stryker. It never does so because a copied version or a copy of Stryker's behaviour fell behind, and nothing has to be edited to keep up with a bump.
- **Means:** Delete `test-timings plan --task mutation` and everything that exists only to copy Stryker's version or behaviour into it (KTD1, KTD2).
- **Authority:** This plan, then `AGENTS.md` (root) and `repos/constitution/`. KTD1 to KTD5 are fixed, and the implementer does not reintroduce any check they remove.
- **Execution profile:** One pull request with two commits.
  - The first holds U3 alone, because it changes an Evaluator surface.
  - The second holds U1, U2, U4, U5 and U6.
- **Stop conditions:** Stop and report if any of these happens:
  - A workflow, action or package outside `scripts/tools/` turns out to call `test-timings plan --task mutation`, or to set `STRYKER_SHARD`.
  - The `scripts/tools` suite still needs Stryker or `effect` after U1.
- **Who finishes:** The implementer pushes the PR and stops. Whoever started the work owns review, merge-queue entry and the wait on CI.

---

## Product Contract

### Summary

The job "plan · test jobs from recorded timings" runs the `scripts/tools` Deno suite before any test matrix exists, so every PR waits on it. One test in that suite compares the Stryker versions hand-typed into `scripts/deno.jsonc` with the Stryker that the flake builds.

A routine `flake.lock` bump of `stryker-js-effect` moved the flake to `@systemfsoftware/stryker-js` 23.2.2 and `@systemfsoftware/stryker-js-cli-contract` 3.1.1. The typed copy stayed at 22.0.0 and 2.0.0, and main went red. This is the second time, after 17 to 22.

### Problem Frame

Stryker ships only as the `stryker-js-effect` flake package: `bin/stryker` plus a `lib/node_modules` tree. Its npm release has no `bin`.

Mutation runs already take the CLI from that package:

- `reusable-mutation.yml` builds the Nix installable that its caller pins by git SHA.
- `scripts/tools/mutation.ts` (`mutation run`) shells out to `stryker plan`, `stryker run` and `stryker merge`. It records a crash when one exits non-zero, and it imports nothing from Stryker.

`test-timings plan --task mutation` is a second, older path, and no workflow calls it. It refuses packages whose config widens the shared mutated set, sizes shards from planned mutants, and hands each shard to `@systemfsoftware/stryker-config` through `STRYKER_SHARD`. To do this it copies Stryker's internals into Deno:

- `mutation-probe.mjs` copies Stryker's config-file discovery.
- `mutation-plan.ts` decodes `stryker plan --out` with the npm package's `ShardPlan`.
- `stryker-reads.ts` imports Stryker's config reader, as a check on the probe.
- `scripts/deno.jsonc` pins the npm Stryker, its contract, `effect` and `@effect/platform-node` to the tree's versions, and overrides `effect` so the scripts and Stryker share one copy.
- `mutation-probe.contract.test.ts` asserts that each pin equals the tree.

Each copy is a second place where Stryker's version or behaviour lives, and the version test turns every flake bump into a required-gate failure.

### Requirements

**Delivery**

- R1. The flake's `stryker` package is the only source of the Stryker CLI and library. Nothing in `scripts/` names a Stryker version or imports a Stryker module.
- R2. Consumers choose their Stryker by git SHA. Callers of `reusable-mutation.yml` set it through the `stryker` input, and this repository sets it through `flake.lock`. Nothing in this repository has to change when either one moves.

**Failure behaviour**

- R3. No check refuses a package because of what its Stryker config sets. A config that Stryker cannot run fails in the Mutation workflow, as `stryker` reports it.
- R4. No test compares Stryker versions, or a copy of Stryker's behaviour, with the flake tree.
- R5. "plan · test jobs from recorded timings" neither builds nor runs Stryker. Elsewhere on the required gate, Stryker is used only where code compiles or runs against it. Those uses are listed under Scope Boundaries.

**Recovery**

- R6. Main's CI is green again on the head that carries this change, and `flake.lock` stays at the bumped `stryker-js-effect` revision.

### Scope Boundaries

- The live mutation path is unchanged: `mutation run`, `reusable-mutation.yml` and `mutation-event-guard`.
- These uses of Stryker stay on the required gate because they test real compatibility, not a copy:
  - The packages that type their Stryker configs against `link:<root>/.stryker/@systemfsoftware/stryker-js` keep that link. The static, affected and test lanes keep `stryker-from-flake` to typecheck and test them. When a Stryker bump breaks their types, the gate is right to go red.
  - The static lane's "stryker refuses a mutation run outside CI" step stays. It runs the real CLI to enforce `REPO-D3`, and it judges no config.
- `flake.nix` keeps `stryker-js-effect` tracking its default branch, and `flake.lock` holds the SHA.
- Considered and not built:
  - **Moving the Stryker-dependent tests out of the required lane** instead of deleting them. That contains the copy rather than removing it. It is worth reconsidering only if a test needs Stryker for something that no Stryker command already reports.
  - **A tolerant reader of `plan.json` in Deno.** Once the planner is gone, nothing reads plans.
  - **Requiring successful CI before an admin merge.** The bypass is a repository-settings choice. Once R5 holds, a stale copy can no longer reach the required gate, because no copy exists.

#### Deferred to Follow-Up Work

- None.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Delete the planner's mutation task rather than repair its pins.** Bumping the pins to 23.2.2 and 3.1.1 would turn main green but leave the copy that broke it, so the next bump would break it again. No caller needs the task: outside `scripts/tools/`, the only `--task mutation` references are in `CONCEPTS.md`, `docs/` and one package's `AGENTS.md`.
- KTD2. **No config refusal anywhere.**
  - The admission rules go with the planner: a config may not set its own `mutate`, widen the shared set, or differ under a shard.
  - They are not moved to `@systemfsoftware/stryker-config`, a lint rule, or `mutation run`.
  - A config that Stryker cannot run crashes in `mutation run`, which already records that as `crash`.
- KTD3. **`scripts/` imports no npm package at all after U1.** The `effect` import in `test-timings.ts` is used only by mutation code (`Result.getOrThrowWith` in the probe and sizing paths). The test file imports `effect` and `ShardPlan` only for mutation tests. `@effect/platform-node` is used only by `stryker-reads.ts`. All four specifiers and the `overrides` block go, and `deno.lock` is regenerated.
- KTD4. **The plan lane stops building Stryker.** After U1, the `scripts/tools` suite does not need `.stryker`. So the plan lane drops its `stryker-from-flake` step, and its Nix install if nothing else in the lane uses it. That keeps R5 true even when a flake bump breaks the Stryker build itself.
- KTD5. **`@systemfsoftware/stryker-config` stops splitting files by `STRYKER_SHARD`.** Only the deleted planner ever set that variable. `mutation run` runs each package whole, passing `--shard 1/1` to Stryker itself. So `shardMutate`, the file rotation, the `STRYKER_SHARD` parsing and its error are dead code, and the `mutate` getter returns `workflowMutate`. The package is published, so this ships with a changeset (`REPO-R2`). It is a pre-1.0 behaviour removal (`REPO-R1`).

### Assumptions

- No repository outside this one calls `test-timings plan --task mutation` or sets `STRYKER_SHARD`. The `sfs-tools` action puts `test-timings` on `PATH` for reusable workflows, but no workflow in this repository passes `--task`. Packages are pre-1.0 (`REPO-R1`), so the removal is allowed as a breaking change either way.

### Sequencing

1. U3 lands first, as its own commit, because `.github/actions/` is an Evaluator surface. On that commit alone the plan lane is still red: the contract test runs without `.stryker` and fails when it reads the missing tree.
2. The second commit holds U1, U2, U4, U5 and U6 and turns the lane green.

Commit subjects:

- `ci(checks-lane): the plan lane builds no Stryker`
- `refactor(scripts)!: delete the mutation planner's copy of Stryker`

The second subject carries `!` because it removes `test-timings plan --task mutation` and `stryker-config`'s shard splitting (`REPO-R1`, `REPO-C2`).

---

## Implementation Units

### U3. Plan lane builds no Stryker

- **Goal:** The required plan lane neither builds nor links the Stryker flake package (R5, KTD4).
- **Requirements:** R5
- **Dependencies:** None
- **Files:** `.github/actions/checks-lane/action.yml`, `.github/actions/stryker-from-flake/action.yml` (description text only)
- **Approach:**
  1. Remove the `stryker-from-flake` step that runs on `if: inputs.lane == 'plan'`.
  2. Remove the plan lane's `cachix/install-nix-action` step if nothing else in that lane uses Nix.
  3. Rename the suite step so it no longer says "including the planner on a foreign workspace".
  4. Leave the `stryker-from-flake` steps in the static, affected and test lanes.
  5. In `stryker-from-flake`'s description, remove the sentence saying the contract test checks `scripts/deno.jsonc` against the tree. This is `.github/actions/` text, so it belongs in this Evaluator commit.
- **Test expectation:** none -- CI wiring; the plan lane's run is the proof.
- **Verification:** The plan lane's log shows no `nix build .#stryker`, and the job passes once the second commit lands.

### U1. Delete the mutation task from test-timings

- **Goal:** `test-timings` plans test jobs only and contains no knowledge of Stryker (R1, R3, R4, KTD1, KTD2).
- **Requirements:** R1, R3, R4
- **Dependencies:** None
- **Files:**
  - Delete: `scripts/tools/mutation-plan.ts`, `scripts/tools/mutation-probe.mjs`, `scripts/tools/stryker-reads.ts`, `scripts/tools/mutation-probe.contract.test.ts`
  - Modify: `scripts/tools/test-timings.ts`, `scripts/tools/test-timings.test.ts`
- **Approach:**
  1. In `test-timings.ts`, remove the mutation branch:
     - the admission and refusal paths, and the split-package refusals;
     - sizing by planned mutants and seconds per mutant;
     - `STRYKER_SHARD` sharding and `--unknown-mutant-seconds`;
     - the `mutation-probe.mjs` sweep;
     - the `effect` import and every import from `mutation-plan.ts`;
     - the `mutation`-specific enrolment in the workspace scan (`script === 'mutation'` and its `mutation:*` carry rule), and the `script !== 'test'` shardability clause;
     - the header comment's description of the `mutation` task.
  2. Keep `--task`, and accept only `test`, its default. No caller in this repository passes it (`reusable-checks.yml` calls `plan` without it), but repositories that run `test-timings` directly may pass `--task test`. Any other value exits non-zero, naming `--task` and the value it got, in the existing flag-refusal style.
  3. In `test-timings.test.ts`:
     - delete the `ShardPlan` import and the `effect` import;
     - delete the nine mutation tests: those named "the mutation plan …", plus the per-mutant-rate, probe-facts, per-shard-refusal, shared-set and sweep tests;
     - delete every fixture helper that only those tests use.
- **Patterns to follow:** The `test` task paths already in `test-timings.ts`. Leave them byte-for-byte unchanged wherever they don't touch the mutation branch.
- **Test scenarios:**
  - The 29 test-task tests left in `test-timings.test.ts` pass unchanged. They cover shardable vitest scripts, `--max-jobs`, `--max-seconds`, remote cache-hit skips, pass records, and the `latest` and `recent` listings.
  - `test-timings plan --task mutation` exits non-zero with the flag-refusal message. If an existing flag-refusal test covers `--task`, update its expected values; add no new test.
- **Verification:**
  - `git grep -n -E 'mutation-plan|mutation-probe|stryker-reads|mutantCountOf|admitMutation|STRYKER_SHARD|unknown-mutant-seconds' -- scripts` returns nothing.
  - `deno check` and the `scripts/tools` suite pass with no `.stryker` present.

### U2. Deno config names no npm package

- **Goal:** `scripts/deno.jsonc` and `scripts/deno.lock` carry no Stryker or `effect` package, pin or override (R1, KTD3).
- **Requirements:** R1, R2
- **Dependencies:** U1
- **Files:** `scripts/deno.jsonc`, `scripts/deno.lock`, `flake.nix`
- **Approach:**
  1. In `scripts/deno.jsonc`, remove these, along with the comments that justify them:
     - `effect`, `@effect/platform-node`, `@systemfsoftware/stryker-js` and `@systemfsoftware/stryker-js-cli-contract`;
     - the `overrides` block.
  2. Before removing `effect`, confirm with `git grep "from 'effect'" -- scripts` that no remaining script imports it.
  3. Regenerate `scripts/deno.lock`. It ends up with no `npm:` entries that only these specifiers pulled in.
  4. In `flake.nix`:
     - drop `mutation-plan.ts` and `mutation-probe.mjs` from the `test-timings` package's `files` (line 69);
     - in the comment on the `stryker-js-effect` input, remove `scripts/` from the list of what reads the tree.
- **Test expectation:** none -- dependency configuration; U1's suite and the `test-timings` flake check are the proof.
- **Verification:** `scripts/deno.lock` contains no `stryker` or `effect` string, and `nix build .#test-timings` (the flake check) succeeds.

### U6. stryker-config stops splitting files by shard

- **Goal:** `@systemfsoftware/stryker-config` carries none of the deleted planner's shard protocol (KTD5).
- **Requirements:** R3
- **Dependencies:** None
- **Files:**
  - Modify: `packages/toolchain/stryker-config/lib/base.js`, `packages/toolchain/stryker-config/lib/base.d.ts`, `packages/toolchain/stryker-config/README.md`
  - Delete: `packages/toolchain/stryker-config/tests/shard-mutate.test.ts`, plus any `tests/__fixtures__` entry only it uses
  - Create: a `.changeset/` intent via `pnpm change`
- **Approach:**
  1. Remove `parseShard`, `rotationOf`, `sliceFiles` and `shardMutate`, so the `mutate` getter returns `workflowMutate`. Keep the getter's lazy expansion if anything else relies on it; otherwise use a plain value.
  2. Update the `base.d.ts` doc comment to match.
  3. In the README:
     - delete the sentence saying the Mutation workflow's planner refuses a config that sets its own `mutate`;
     - drop "narrowed to the files this shard owns" from the `sharedConfig` row.
  4. Changeset: `minor`, since the version is pre-1.0 and behaviour is removed. Its body states, as facts a consumer can observe, that `STRYKER_SHARD` no longer narrows `mutate` and no longer throws.
- **Test expectation:** none -- dead-code removal; the package's remaining tests and typecheck are the proof.
- **Verification:** `git grep -n STRYKER_SHARD -- packages` returns nothing, and `pnpm --filter @systemfsoftware/stryker-config` typecheck and test pass.

### U4. Doctrine no longer cites the removed gate

- **Goal:** No doctrine file names the Mutation plan, or its planner, as a gate that refuses a config (R3).
- **Requirements:** R3
- **Dependencies:** U1
- **Files:** `CONCEPTS.md`, `packages/sim/differential-spec/AGENTS.md`, `docs/solutions/architecture-patterns/config-gates-judge-every-environment-the-run-loads-them-in.md`, `docs/solutions/tooling-decisions/mutation-planner-pins-stryker-by-its-published-surface.md`, `docs/solutions/architecture-patterns/label-routed-rules-are-unfalsifiable.md`, `docs/solutions/architecture-patterns/mutation-budgets-split-rule-packages-into-private-cells.md`
- **Approach:**
  1. In `CONCEPTS.md`, remove the Mutation plan admission gate, and the run-shape entries that depend on it.
  2. In `packages/sim/differential-spec/AGENTS.md`, set DS-A1's gate to `review`.
  3. Mark `config-gates-judge-every-environment…` and `mutation-planner-pins-stryker…` as superseded, each with a one-line pointer to the record U5 updates. Do not delete them.
  4. In `label-routed-rules-are-unfalsifiable.md` (line 7) and `mutation-budgets-split-rule-packages-into-private-cells.md` (line 23), delete the clause saying the planner refuses a config.
- **Test expectation:** none -- documentation.
- **Verification:** `git grep -n -i -E 'task mutation|mutation (plan|planner)' -- ':!docs/plans'` returns only the two superseded records.

### U5. Learning record

- **Goal:** The repository's record of why Stryker comes only from the flake explains how this second drift happened, and why the fix deletes the copy instead of testing it.
- **Requirements:** R1, R4
- **Dependencies:** U1, U2
- **Files:** `docs/solutions/build-errors/stryker-ships-only-as-its-flake-package.md`
- **Approach:** Update the record in place rather than adding a new one.
  - Its fix section no longer says that `scripts/deno.jsonc` pins the tree's versions.
  - A new symptom paragraph covers the `flake.lock` bump that left the Deno pins behind.
  - The Learned section adds two points. A copy of a version kept for a second delivery channel drifts on the next bump of the first. The cure is to delete the copy, not to test it.
- **Test expectation:** none -- documentation.
- **Verification:** The record's fix section matches the tree after U1 and U2.

---

## Verification Contract

| Check                                                                                                                                                                                 | Proves                                                 | When                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------- |
| `deno check` and `deno test --config=scripts/deno.jsonc --lock=scripts/deno.lock --frozen --allow-read --allow-write --allow-env --allow-run scripts/tools/`, with no `.stryker` link | R4, R5: the suite needs no Stryker                     | After U1 and U2                 |
| `nix build .#test-timings`                                                                                                                                                            | U2: the flake package builds from the trimmed file set | After U2                        |
| `pnpm --filter @systemfsoftware/stryker-config` typecheck and test                                                                                                                    | U6                                                     | After U6                        |
| `pnpm check:local`                                                                                                                                                                    | The repository gate                                    | After the last edit (`REPO-D1`) |
| CI on the PR head: "plan · test jobs from recorded timings" and "the gate (pnpm check:ci)" green, with no Stryker build in the plan lane                                              | R5, R6                                                 | Before merge                    |
| `pnpm exec commitlint`                                                                                                                                                                | The two subjects under Sequencing                      | Each commit                     |
| `.github/workflows/changeset-check.yml`                                                                                                                                               | U6's changeset is present and the bump is `minor`      | On the PR                       |

---

## Definition of Done

- U1 to U6 have landed in one PR, with U3 as its own first commit.
- Nothing in `scripts/` names a Stryker version or imports a Stryker or `effect` module. Other mentions of Stryker are fine, such as `mutation.ts` running the CLI or the comments in `bench-mutation.mjs` and `pack-all.mjs`.
- No test in the repository compares a Stryker version, or a copy of Stryker's behaviour, with the flake tree.
- `STRYKER_SHARD` appears nowhere outside past changelogs.
- Main is green on the merged head, with `flake.lock` at the bumped `stryker-js-effect` revision.
- The diff carries no code left over from abandoned approaches, such as pin bumps, relocated tests or tolerant readers.
