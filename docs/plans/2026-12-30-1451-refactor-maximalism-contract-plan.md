---
title: Maximalism Gate and Law Contract - Plan
type: refactor
date: 2026-12-30
topic: maximalism-contract
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Maximalism Gate and Law Contract - Plan

## Goal Capsule

- **Objective:** Make first-party invariants and CI grading enforce one consistent law set through types, construct-scoped lint rules, cached Bend proof checks, and deterministic gates that refuse failing cases on clean trees, replacing contradictory prose and review-only enforcement across the main repo and its upstream rule repositories.
- **Means:** Apply Lauren Tan's maximalism (types/invariants first, construct lint rules second, Bend proofs for existing proved laws, runtime verification at real boundaries) over prose and human diff review, including all required cross-repository fixes, with Gemini settling every cross-rule and cross-repo contradiction.
- **Product authority:** The owner's maximalism request plus explicit owner instructions to work with Gemini to wipe out every contradiction, include cross-repo fixes, respect `SF-GATE-5` grader isolation, and leave locked surfaces untouched; `AGENTS.md`, `repos/constitution/CODING_STANDARDS.md`, `repos/constitution/GRADERS.md`, `repos/constitution/REVIEW.md`, `repos/constitution/WORKING.md`, `docs/plans/2026-12-28-1019-refactor-no-prose-plan.md` (R1–R16), and Gemini Round 1–3 design rulings on [thread `6fae4691959eb881`](https://gemini.google.com/app/6fae4691959eb881), closing with Round 3 ask `20261230T194419Z-855e4f77` (`R1`–`R12` ruled and `ALL CONTRADICTIONS RESOLVED: YES`).
- **Open blockers:** None for the 17 active local PR groups (`PR1`–`PR17`) or the 9 cross-repo Wave-1 PRs in this run. Every requirement and C1–C30 item has one settled disposition; leave-alone and denied-closed items are closed decisions, and merge/npm-gated Waves 2–6 (including `Y-GATE-TESTDISC-PIN`'s unpublished npm version dependency) are deferred follow-up work, not active-run blockers.
- **Execution profile:** Deep multi-PR refactor. Active implementation ships from this repository as seventeen parallel PR groups (`PR1`–`PR17`, `### Implementation Units`, one PR group per unit `U1`–`U17`) whose file sets are pairwise disjoint and none of which depends on another's code. Cross-repo Wave-1 PRs build in their own repository worktrees during this run's cross-repo pass (see `### Cross-Repository Wave-1 Pass` and KTD3), and merge- or release-gated Waves 2–6 wait on their named upstream merges and published npm version before execution (`### Deferred to Follow-Up Work`). `lfg` ships the active local groups, never merges PRs itself because the owner granted no merge authority, and drives CI to decided through `ce-babysit-pr`.
- **Finishing and shipping owner:** This session (`lfg` orchestrating `ce-work` inline natively, then pre-ship review, `pr_review` plus `pr-review-approve` approval as `kiro-systemf[bot]`, and Mergify queueing by `.mergify.yml` conditions).

## Product Contract

### Summary

Ship 47 single-purpose, dependency-ordered pull requests across four repositories (47 total: 30 grader-only, 14 non-grader, 3 non-grader-instruction) in six waves, starting 26 independent PRs in Wave 1. Align upstream law, beta compound packs, and local enrolled packs first, clean all measured source and test violations without allowlists or baselines, and only then enable the matching grader rules on proven clean trees. Explicitly leave over-broad or refuted items alone and close locked-surface and settings-lock hardening requests without PRs or owner questions.

### Problem Frame

Rules that agents and reviewers actually load contradict one another: `AGENTS.md` cites undefined `OPS-4`, misapplies `SF-IMP-4` to runtime tests, links nonexistent userland instruction files, and asserts `A review blocks each` on prose that `REVIEW.md` forbids reviewers from citing; the local tests pack both overrides and disclaims upstream packs, links a deleted `AGENTS.md` heading, and states a property-timeout rule inconsistent with `SF-TST-7`; upstream beta `check-hygiene` bans CI contracts and lint rules that `GRADERS.md` and `settled-settings.json` require.

Several grader promises fail in practice: `scripts/affected-integration` exits 0 and omits suites when `vitest list` fails (leaving `integration` skipped rather than failed or cancelled after #11867); the published `no-inline-suppression` `11.0.0-beta.11` package declares `bin` at `./src/no-inline-suppression.ts`, which is not in its `dist`-only tarball; `scripts/check` runs `locked-surfaces` a second time outside `settings-lock` status so an owner-approved locked-surface task can never merge; 13 Bend cores run proofs inside artifact `build` despite `bend-laws` requiring a cached test task.

Cast-cleanup volume is not the bottleneck. The "~6,700 cast lines" figure counted `repos/`, `vendor/`, and English comments like "as anyone". Comment-stripped first-party non-test source outside `repos/` and `vendor/` has zero code `as any` (one string literal match), 14 `as unknown as` lines, two deliberate `@ts-expect-error` negative constants in `packages/server/deploy-table/src/stages.ts`, and 42–45 lint-disable directives: exactly 47 `no-inline-suppression` findings across 35 files. All 56 `test-types/` packages already run `tstyche` in `typecheck`. The real gap is contradictory laws and unwired, mis-pathed, or fail-open gates.

### Key Decisions

- **Amend `SF-TST-1` upstream and keep root files as symlinks** rather than maintaining non-symlink local `CODING_STANDARDS.md` or `REVIEW.md` forks or editing `CLAUDE.md` imports. Root files are mode `120000` symlinks into `repos/constitution/`, and `no-prose` R12 keeps `CLAUDE.md`'s constitution import as it is. `Governs R1, R3, R6, R9`
- **Scope the throwing-unwrap ban to `Workflow.make` decision modules** rather than an Effect-wide `getOrThrow`/`orDie`/`throw` ban (~431 `getOrThrow` and ~854 `orDie` occurrences outside tests). Decision modules had exactly six `getOrThrow` calls in four files and zero `orDie` or `throw`. Contradiction settled by Gemini on thread `6fae4691959eb881` (closing ask `20261230T194419Z-855e4f77`); it replaces the current `AGENTS.md` Errors-travel-up sentence ``No `orDie`, `getOrThrow` or `throw`; `die` only for our own broken invariant.`` only in Wave-6 `Y-INST-ROOT`, after `C-STD`'s `SF-IMP-6` has merged upstream and been synced by `Y-SYNC-STD`. `Governs R2, R13`
- **Enable only `effecttsgo/missing-effect-context` and `missing-effect-error`, leaving `unstable-api-usage` off** (supersedes Round 2's three-rule parity after measurement). `unstable-api-usage` produced 472 errors on standard Effect 4 platform APIs and is already `'off'` in upstream recommended. `Governs R19`
- **Run `no-inline-suppression` as an external root `lint:*` gate from repo-root cwd** with a fixed published `dist/` bin path. Running inside oxlint could be silenced by `oxlint-disable`, and `pnpm --filter ... exec` changes cwd so `git ls-files` would scan one package instead of the repository. `Governs R15, R16, R18`
- **Move Bend proof verdicts into cached `test` scripts and reject private flake inputs in CI/dev shells.** Satisfies `bend-laws` proof placement without adding a turbo task; avoids pulling private `systemfsoftware/workstation` into a public-input-only `nix/flake.nix` and avoids its `-P=laws` wrapper crash. `Governs R21, R22`
- **Include cross-repo fixes, ship grader changes alone, and keep locked surfaces untouched** (session-settled: user-directed — chosen over local-only or mixed grader/cleanup PRs: the owner explicitly asked for cross-repo fixes, `SF-GATE-5` grader isolation, and locked-surface respect). `Governs R4, R7, R14, R29, R30`
- **Settle every rule contradiction with Gemini on the shared thread before shipping law or gate text** (session-settled: user-directed — chosen over local unilateral design rulings: the owner instructed working with Gemini to wipe out every contradiction, and Round 3 ask `20261230T194419Z-855e4f77` closed with `ALL CONTRADICTIONS RESOLVED: YES`). `Governs R1, R2, R7, R9`

### Requirements

**Constitution, upstream packs, and local pack precedence**

- R1. `C-STD` amends `SF-TST-1` in upstream `CODING_STANDARDS.md` to state the narrowest honest seam directly (consumer contracts via published entry, same-package exported pure helpers tested from `src/**/__tests__` by relative import with no export added for tests, private helpers via `import.meta.vitest`, adapters via their port) and adds one `SF-IMP-5` sentence that pure invariants closed by a formal proof need no runtime integration test.
- R2. `C-STD` adds `SF-IMP-6` (next free ID after verified `SF-IMP-1`, `3`, `4`, `5`) requiring recoverable Effect failures to travel as typed errors with cause kept and requiring modules calling `Workflow.make` on imported `Workflow` to handle `Result`/`Option` via `Result.match`/`Result.all`/`Option.match` rather than `getOrThrow`/`getOrThrowWith` or `throw`, without banning `getOrThrow` or `orDie` outside `Workflow.make` decision modules (settled by Gemini on thread `6fae4691959eb881`, closing ask `20261230T194419Z-855e4f77`, resolving the contradiction with `AGENTS.md` `Errors travel up`; the `AGENTS.md` sentence ``No `orDie`, `getOrThrow` or `throw`; `die` only for our own broken invariant.`` is replaced by `Y-INST-ROOT` only after `C-STD` and `Y-SYNC-STD` have merged, never before).
- R3. `C-REV` clarifies `REVIEW.md` so an enrolled compound pack's explicit seam/placement rule narrows `SF-TST-1` within P0 limits and satisfies review without an `SF-TST-1` P1 on the same placement, and narrows the `.tst.ts` P1 bullet to type assertions (`as T` other than `as const`), `@ts-expect-error`/`@ts-ignore` and explicit `any` while allowing import aliases and `as const`. (pack: tests, README.md)
- R4. `C-GRD` clarifies `GRADERS.md` `SF-GATE-4` to distinguish construct/behavior selection inside a lint body from permitted test-runner boundaries and exact-path asset protection lists, and adds one `SF-GATE-6` cross-reference to `SF-GATE-5` requiring non-grader violation cleanup on `main` before enabling a rule at error in its own grader-only PR on a clean tree.
- R5. `C-WRK` amends only the existing `SF-WRK-8` characterization clause in `WORKING.md` so characterization tests before brownfield refactoring cover behavior not already held by a type or proof (`SF-IMP-5`) at narrowest seam (`SF-TST-1`), never as review coverage demands on unrelated diffs, and adds no new rule ID.
- R6. Constitution changes reach this repo through four single-file `git subtree pull` PRs (`Y-SYNC-STD`, `Y-SYNC-REV`, `Y-SYNC-GRD`, `Y-SYNC-WRK`) in linear merge order after each upstream PR merges on `constitution` `main`, keeping root `CODING_STANDARDS.md` and `REVIEW.md` at git mode `120000` and `CLAUDE.md` untouched.
- R7. Six upstream pack PRs on `systemfsoftware` branch `beta` align rules without private tokens: `B-TST-DEL` (`SF-TST-5` fix valid failing tests vs delete defective tests, `SF-TST-7` timeout input-schema fix vs scenario deletion), `B-TST-CFG` (ban config-value/config-mirroring tests only, permit behavioral tests with injected config inputs, leave lint/CI/preflight gates to `GRADERS.md`), `B-HYG-LINT` (types/invariants enforce without occurrence count, lint guards unambiguous construct decisions with delegated grader approval satisfying `SF-GATE-5` task isolation, no R9 prose replays for type/lint gates), `B-HYG-CI` (ban LLM grading of repo prose, timing/cost merge gates, and duplicate checks on the same files; permit manifest/export, task-graph closed-list, workflow/merge-queue, release-age and locked-surface build/security boundary contracts), `B-PROP-EX` (replace `Result.getOrThrow` examples with non-throwing `Result.match`/`Result.isSuccess`), and `B-PROP-RT` (schema round-trip laws generated by `@systemfsoftware/effect-schema-vite` or contract generator, not hand-written per-schema property tests). (pack: tests, a-property-earns-its-place.md)
- R8. `Y-PACK-PIN` pins `.compound-engineering/config.yaml` `packs[0]` `ref` to a full 40-character `origin/beta` commit SHA after all six R7 pack PRs merge, proving each merge SHA is an ancestor of the pinned SHA with `git merge-base --is-ancestor` and asserting `packs-resolve` loads non-empty packs containing the merged `B-TST-CFG` text so stale `ref: beta` cache cannot survive. (pack: tests, README.md)

**Test placement, round-trip ownership, and clean-tree `no-test-file-in-src`**

- R9. `Y-PACK-TESTS` (grader-only, 4 local tests-pack files after `Y-PACK-PIN` and `Y-SYNC-STD`) fixes the broken `AGENTS.md#where-a-test-lives` link, replaces both the blanket override and the "not an enforcement contract" disclaimer with one precedence paragraph matching synced `REVIEW.md`, reconciles timeout wording with `SF-TST-7` (fix input schema or delete a single-scenario encoding, never raise timeout, lower draws or narrow generator) and `SF-TST-5` (delete defective assertions), assigns schema round-trip laws to generated laws, states the exact verified `younna/properties-only-for-workflows` behavior (no property outside `*.workflow.property.test.ts`, no `*.workflow.test.ts` example files), and keeps expected-value provenance in one owning rule file cross-referenced from the other. (pack: tests, README.md) (pack: tests, a-property-earns-its-place.md) (pack: tests, the-export-line-picks-the-home-of-a-unit-test.md) (pack: tests, a-parser-or-helper-is-tested-by-a-table-of-examples.md)
- R10. `Y-PROD-INT-MOVE` (non-grader) `git mv`s all 9 `*.integration.test.ts` files from `src/__tests__/` into `tests/` of their `unit: "application"` owning stacks (`stacks/billing` 8 files, `stacks/type-checker` 1 file), rewriting only relative import paths by the one-directory depth delta, leaving shared fixtures in place and editing zero config or `package.json` files.
- R11. `Y-PROD-SCHEMA-RENAMES` and `Y-PROD-TRACE-RENAMES` are pure `git mv` renames inside `src/__tests__/` with byte-identical file contents (no assertion or round-trip block deleted) to lane-free `<stem>.test.ts` names that pass installed `isPlainUnitTestBasename` (segment before `.test` not in `REFUSED_LANE_WORDS`) and `younna/unit-test-no-io`, with `Y-PROD-TRACE-RENAMES` running only after `Y-GATE-TESTDISC-PIN` pins release V carrying upstream `systemfsoftware#1505` lane reclassification and all three target sets verified not to import `lanesOf` harness packages or call `it.prop`.
- R12. `Y-GATE-NO-TEST-IN-SRC` (grader-only, only `packages/toolchain/oxlint-preset/src/index.ts`) removes the `no-test-file-in-src` `'off'` entry from `plainUnitTestsAllowed` and deletes the whole `testsOfPackageInternals` constant (including its dead `app-grant-deletion.integration.test.ts` entry and its `younna/unit-test-no-io` exemption) after R10, R11 and `Y-GATE-TESTDISC-PIN` merge, enabling upstream `no-test-file-in-src` on a clean tree with zero allowlists or baselines. C11 stays leave-alone (no ad-hoc `SF-IMP-5` migration-exemption prose) and owner-settled real-gherkin boundary tests in `docs/plans/2026-12-29-1804-refactor-real-gherkin-integration-tests-plan.md` remain lawful under `SF-IMP-5`.

**Lint rules, suppression gates, and type refusals**

- R13. `Y-PROD-WF-GETORTHROW` (non-grader, 4 workflow files) replaces all six `getOrThrow` calls in `check-render.workflow.ts`, `observe-declared-read.workflow.ts`, `capture-token.workflow.ts` and `derive-regime.workflow.ts` with `Result.match`/`Option.match`/`Result.all` and verified total `DateTime` construction preserving fault order and output, and then `Y-GATE-WF-ERRORS` (grader-only, rule file, RuleTester test, plugin index, `whole-tree.ts`) adds and enables `younna/no-throwing-unwrap-in-workflow` selected by construct (resolved `Workflow` import binding called as `Workflow.make(...)`, never a `.workflow.ts` filename glob) refusing `Result`/`Option` `getOrThrow`/`getOrThrowWith` and `ThrowStatement` with Expected/Actual/Fix messages naming `Result.match`/`Option.match`/`Result.all`, passing non-`Workflow.make` modules and clean `Workflow.make` modules.
- R14. `Y-GATE-TESTDISC-PIN` (grader-only `pnpm-workspace.yaml` `overrides` two test-discipline keys, `packages/toolchain/oxlint-preset/package.json` devDependencies, and `pnpm-lock.yaml`) pins exact published npm version V only after `B-NIS` merges to `systemfsoftware` `beta`, the changesets bot release PR on `beta` also merges, and npm-published V's tarball is verified to contain `./dist/no-inline-suppression.mjs` at `bin` and to run `--exclude`; it leaves `minimumReleaseAge` and `minimumReleaseAgeExclude` byte-identical (`@systemfsoftware/*` already excluded so `settings-lock` `release-age` passes without owner approval) and leaves `no-test-file-in-src` `'off'`.
- R15. `B-NIS` is one grader-only 4-file PR on `systemfsoftware` `beta` fixing published `bin["no-inline-suppression"]` from missing `./src/no-inline-suppression.ts` to shipped `./dist/no-inline-suppression.mjs` (keeping `files: ["dist"]`) and adding to `src/no-inline-suppression.ts` repeatable `--exclude <prefix>` applied to `trackedSources()` when positional args are empty or to positional args when given, exit code 2 on unknown flags or missing `--exclude` argument, and `SF-GATE-3` exit code 2 refusal when zero files remain after exclusions (never exit 0 on an empty corpus), with matching unit tests and one patch `.changeset/nis-exclude-pathspecs.md`.
- R16. Non-grader source-only burn-down PRs `Y-PROD-SUPPRESSIONS-*` (six file-partitioned PRs with zero shared file between any two) and `Y-PROD-STAGES-CLEANUP` remove all 47 `no-inline-suppression` findings (45 inline disable directives plus 2 `@ts-expect-error` in `stages.ts`) and all 14 `as unknown as` casts in scope by fixing the underlying types per the diagnostic's Expected/Actual/Fix (Schema decode or type guard at external boundary, sound base row type or Schema for generic `Entry` map storage in starter `hooks.ts`, exact pipeable overloads, `Effect.suspend`/`Effect.sync` for lazy-effect), never adding `as` (except `as const`), `any`, suppression comments, test-only exports, file moves, or config/manifest edits; starter files outside root workspace globs are verified with standalone starter `typecheck` and root oxlint in addition to normal `pnpm --filter` checks on workspace packages.
- R17. `Y-GATE-DEPLOY-TSTYCHE` (grader-only 5 files, `deploy-table` `package.json` and `test-types/` plus `pnpm-lock.yaml`, chained after `Y-GATE-TESTDISC-PIN`) wires `typecheck` to `effect-tsgo tsrs -b --checkers 2 && tstyche` with `tstyche: catalog:` (8.0.0 already in catalog) and `public-site-edge`-style `test-types/tsconfig.json` + `test-types/tsconfig.test.json` (no `tstyche.json`, no root `tsconfig.json` reference) and `test-types/stages.tst.ts` containing the two type-only refusal assertions (prod fault mode not assignable, cyclic `needs` not callable) with no `as` or `@ts-expect-error`, keeping inline `stages.ts` assertions untouched until `Y-PROD-STAGES-CLEANUP` then removes `stages.ts` lines 449–454 and any now-unused local type/import.
- R18. `Y-GATE-NO-SUPPRESSION` (grader-only, root `package.json` only) adds `"lint:suppressions": "./packages/toolchain/oxlint-preset/node_modules/.bin/no-inline-suppression --exclude repos/ --exclude vendor/"`, running from repo-root cwd so `trackedSources()` (`git ls-files`) scans all first-party sources minus `repos/` and `vendor/` and joins root `lint` (`pnpm run --no-bail "/^lint:/"`) and `//#lint` (which `scripts/check` `static` already runs via `--filter=//` at line 730) with no new turbo task, workflow job or step, proven by a planted tracked directive failing and an exclude-everything run exiting 2. `gritlint-rules/root-tasks-closed-list.md` (`nextAction`) explicitly names a root `lint:*` script run by `//#lint` as the prescribed alternative to a new `turbo.json` task. (pack: merge-queue-and-runners, the-merge-queue-draft-is-the-only-gate.md)

**Remaining lint enablements (`SF-GATE-6` cleanup before enablement)**

- R19. `Y-GATE-EFFECT-MISSING` (grader-only `packages/toolchain/oxlint-preset/src/whole-tree.ts` only, after `Y-GATE-WF-ERRORS` on the same file) deletes only `'effecttsgo/missing-effect-context': 'off'` and `'effecttsgo/missing-effect-error': 'off'` from `tsgoRulesOff` to restore upstream recommended `'error'` on the clean tree, keeping `'effecttsgo/unstable-api-usage'` `'off'` and `scripts/check` TS377 non-fatal display filtering unchanged per `effect.json` `"ignoreEffectErrorsInTscExitCode": true`.
- R20. `Y-PROD-NO-SLEEPS-CLEANUP` (non-grader test files only) replaces fixed-time sleeps matched by `no-sleeps` with condition waits (`expect.poll`, `vi.waitFor`, Playwright web-first assertions, or `Effect.repeat`/`TestClock`) keeping every following assertion intact and unweakened, after verifying exact AST matches including confirming `no-sleeps.test.ts` has zero executable CallExpression hits; then `Y-GATE-NO-SLEEPS` (grader-only `whole-tree.ts` only, after `Y-GATE-EFFECT-MISSING` on the same file) adds `'younna/no-sleeps': 'error'` to the existing `files: ['**/*.{ts,tsx,mts,cts}']` rules map so the rule's own `TEST_FILE` regex scopes test/spec/story/journey files without filename allowlists.

**Bend proofs and law tooling**

- R21. `Y-GATE-BEND-TEST` (grader-only 13 standalone core `package.json` files, `depends_on: []`) changes each `scripts.build` to `mkdir -p dist && bend Core.bend -o dist/Core.mjs` and adds `scripts.test` equal to `grep -qF $(sha256sum LAWS.bend | cut -c1-64) FREEZE.json && bend PROOF.bend --verdict`, using the existing `turbo.json` `test` task (`dependsOn` already includes `build`, `cache: true`) with zero `turbo.json`, lockfile, `LAWS.bend` or `PROOF.bend` byte changes, leaving `stacks/billing` and kit picture `codegen` Bend runs untouched and accepting that proofs gate merge-queue `checks / check` (`test`) rather than pre-queue `CHECK_SCOPE=static` per the owner ruling that the merge queue is the only gate. This satisfies `bend-laws` verbatim "`bend PROOF.bend --verdict` runs as its own cached test task that gates the merge, never inside the artifact build" and the local no-new-turbo-task rule. (pack: merge-queue-and-runners, the-merge-queue-draft-is-the-only-gate.md)
- R22. `W-BEND-VERIFY` (private `systemfsoftware/workstation` repo, grader-only `pkgs/bend-tools/src/bend-laws.ts` and `pkgs/bend-tools/src/bend-laws_test.ts`) makes `verify --ask-id` exit non-zero on `diffDraft` status `changed` as well as `weakened`/`draft_missing` (passing only `identical`) while keeping `--no-draft` behavior byte-identical, and `younna-ai` never wires `bend-laws-tools verify --no-draft` into `nix/flake.nix` or `scripts/check-tools` (rejected because `workstation` is a private GitHub repo requiring auth during Nix flake evaluation and its Nix wrapper's `-P=laws` Deno permission flag crashes `verify` outside a directory named `laws`).

**Queue ejection, duplicate-check removal, and repo instruction/doc truth**

- R23. `Y-GATE-AFFECTED` (grader-only `scripts/affected-integration` only, `.mergify.yml` and `static.yml` untouched) replaces both silent `continue` branches on `vitest list` and `jq` failure with `exit 1` plus stderr reason so the failing `static` step ejects the PR via existing `-check-failure = static`, updates the header comment so it stops claiming `It is not a gate`, and `Y-PACK-MERGEQ` (grader-only `the-merge-queue-draft-is-the-only-gate.md` only) replaces `No rule waits for either.` with the exact verified distinction that all 5 queues' `queue_conditions` only eject `-check-failure`/`check-cancelled` for `static` and `integration` and `merge_conditions` requires only `check-success = checks / check`. (pack: merge-queue-and-runners, the-merge-queue-draft-is-the-only-gate.md)
- R24. `Y-GATE-CHECK-LOCK` (grader-only `scripts/check` only) deletes the 4-line duplicate `locked-surfaces` block at `scripts/check:322-325` (`merge_conditions` only requires `checks / check`, which has no owner-override branch), leaving `locked-surfaces` enforced on ordinary PRs via main's `settings-lock` status (`scripts/settings-lock-status` `judge()` already runs `scripts/settings-lock "$main" "$merged" && scripts/locked-surfaces "$main" "$merged"` on every PR head) so `queue_conditions`'s existing `or approved-reviews-by = ryanleecode` branch on `settings-lock` is reachable for an owner-named task while all bot-approval clauses and `.mergify.yml` stay unchanged and `scripts/locked-surfaces` and `scripts/locked-surfaces.test` are never touched.
- R25. Three non-mixed PRs fix stale doc/skill paths: `Y-PACK-DEPLOY-LINKS` (grader-only, 4 `deploy-stacks` pack files replacing dead `DEPLOYMENT.md` links with live `packages/server/deploy-table/src/stages.ts` or `stage.ts` targets matching each bullet's claim); `Y-CS-APP-SDK-LINK` (`gate_class: non-grader`, only `userland/app-sdk/CODING_STANDARDS.md`, replacing dead `packages/app-release/scripts/pinned-set.ts` with live `packages/server/app-release-node/src/pinned-set.ts` and leaving intentional app-relative `src/server.ts` alone — relabeled per Gemini R1 because no rule or threshold changes); and `Y-SKILL-DESKEVAL-LINK` (single-file `non-grader-instruction`, only line 50 of `.claude/skills/desk-evals/SKILL.md` replacing `"Where a test lives" in the root AGENTS.md` with `.compound-engineering/packs/tests/` and deleted `stacks/platform/tests/record-tools.integration.test.ts` with live `stacks/apps/tests/apps-record-worker.integration.test.ts`, line 49 `stacks/platform/scripts/` unchanged). (pack: deploy-stacks, a-stage-deploys-in-one-job.md)
- R26. `Y-DOC-TRUTH` (non-grader, `docs/explainers/what-desk-is.md` and `CONCEPTS.md` only, no new `.md` files) fixes the 3 verified broken relative links in `what-desk-is.md` lines 123–124 (pointing to the live `packages/contracts/desk-v1/src/` schema file that defines the version/attempt rule without dead `DK-6`/`DK-7` IDs, `versionMarkOf` in `packages/server/desk-evidence/src/judge-record.ts`, and `stacks/apps/src/desk-v1/desk-v1-service.ts`) and makes every `##` and `###` heading in `CONCEPTS.md` unique by folding the duplicate `## Account erasure` H2 and disambiguating the second `Egress pool` and `Release` H3 headings from their own definition bodies with zero body definitions lost.
- R27. `Y-INST-ROOT` (single-file `non-grader-instruction` PR on `AGENTS.md` only, depending on `Y-SYNC-STD`, `Y-SYNC-WRK` and `Y-GATE-WF-ERRORS` so no citation precedes its law or lint) applies the verified 4,309-byte candidate (`<=` 4,316-byte merge-base cap under `scripts/agents-length`) with the five exact edits in `Y-INST-ROOT` in the PR catalog below, keeping `## Locked surfaces` through `## Zero customers` byte-identical and `CLAUDE.md` untouched.
- R28. `Y-INST-WRITE-A-TEST` (single-file `non-grader-instruction` PR on `.omp/rules/write-a-test.md` only, after `Y-SYNC-STD`) keeps frontmatter byte-identical and replaces duplicate placement prose in the body with one short pointer to `.compound-engineering/packs/tests/` for homes/seams, `SF-IMP-5` and `SF-IMP-4` for whether a test is warranted, and requirement or recorded payload for expected values, introducing zero `OPS-4` references.

**Global guardrails on every PR**

- R29. Every grader change ships only in a `grader-only` PR holding zero non-grader files, every `non-grader` and `non-grader-instruction` PR holds zero grader files, and every enabled grader proves clean-tree pass with zero allowlists/baselines/warnings and refusal of a planted failing case (`SF-GATE-5`, `SF-GATE-6`, and `no-prose` R5 requiring exact replacements in refusal messages).
- R30. No PR in this contract touches `scripts/locked-surfaces`, `scripts/locked-surfaces.test`, `stacks/builder/test-types/the-builder-acts-through-code-mode.tst.ts`, `.mergify.yml`, `CLAUDE.md`, `scripts/settled-settings.json`, `scripts/settings-lock`, `scripts/settings-lock-status` or `.github/workflows/settings-lock.yml`, and the only `settled-settings` path intersected (`pnpm-workspace.yaml`) keeps `release-age` keys and list byte-identical.
- R31. Every PR, commit and file in public repositories `systemfsoftware/constitution` and `systemfsoftware/systemfsoftware` contains zero private downstream names, paths, people, bot handles, host paths or private IDs (`No private in public`, `SF-SEC-1`), and no new doc, config, package or Worker name introduces `Stead` while existing rule ID `platform-worker-declared-by-stead` stays unchanged.
- R32. All 47 PRs merge into their target base branches in topological `depends_on` order (strictly earlier wave for every dependency, where `depends_on` means merged to base branch and for `Y-GATE-TESTDISC-PIN` additionally published npm V) while independent units build in parallel from Wave 1 and stacked branches carry `Depends-On` in PR bodies, and each PR is approved through the repository's AI review and approval route into Mergify `checks / check` with nothing routed to the owner for review or merge; the plan document itself is never shipped alone in a PR (`scripts/check:318-320`).

### Build Waves (First-to-Last Order)

All `depends_on` edges satisfy `wave(dep) < wave(pr)` (mechanically computed by DAG longest-path layering over the 47 PRs, stricter and cleaner than Gemini's draft wave list which needed its own note moving `Y-PROD-STAGES-CLEANUP` out of Wave 1). Within a wave all PRs have disjoint files and independent prerequisites and can be built in parallel. Wave numbers and the C2 row's `PR ids` cell are locally normalized over Gemini Round 3's ruled DAG edges and catalog coverage (including grouping the suppression burn-down PRs into C2's trace and fixing Gemini draft wave-list placements such as `Y-PACK-PIN` and `Y-PROD-STAGES-CLEANUP`); they are not presented as a verbatim Gemini wave-list cell.

```mermaid
flowchart TB
  U1[Constitution main C-STD then C-REV C-GRD C-WRK] --> S1[Single-file subtree pulls in same order]
  S1 --> A1[AGENTS.md and local tests pack and skills]
  B1[Beta packs 6 PRs merge] --> P1[Y-PACK-PIN 40-char SHA] --> T1[Y-PACK-TESTS]
  N1[B-NIS merge plus beta release PR merge] --> V1[npm V published and verified] --> PIN[Y-GATE-TESTDISC-PIN]
  PIN --> TR[Trace renames] --> NT[no-test-file-in-src enable]
  MV[Integration moves and schema renames] --> NT
  CL[Source suppressions stages and sleep cleanups] --> G1[Suppression no-sleeps and effecttsgo gates]
  NT --> Q[Mergify checks / check merge gate]
  G1 --> Q
  B2[Y-GATE-BEND-TEST proofs in cached test scripts] --> Q
```

- **Wave 1 — 26 PRs (build first, every `depends_on` empty):** `B-HYG-CI`, `B-HYG-LINT`, `B-NIS`, `B-PROP-EX`, `B-PROP-RT`, `B-TST-CFG`, `B-TST-DEL`, `C-STD`, `W-BEND-VERIFY`, `Y-CS-APP-SDK-LINK`, `Y-DOC-TRUTH`, `Y-GATE-AFFECTED`, `Y-GATE-BEND-TEST`, `Y-GATE-CHECK-LOCK`, `Y-PACK-DEPLOY-LINKS`, `Y-PACK-MERGEQ`, `Y-PROD-INT-MOVE`, `Y-PROD-NO-SLEEPS-CLEANUP`, `Y-PROD-SCHEMA-RENAMES`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4`, `Y-PROD-SUPPRESSIONS-OTHER-1`, `Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1`, `Y-PROD-WF-GETORTHROW`.
- **Wave 2 — 5 PRs:** `C-REV`, `Y-GATE-TESTDISC-PIN`, `Y-GATE-WF-ERRORS`, `Y-PACK-PIN`, `Y-SYNC-STD`.
- **Wave 3 — 8 PRs:** `C-GRD`, `Y-GATE-DEPLOY-TSTYCHE`, `Y-GATE-EFFECT-MISSING`, `Y-INST-WRITE-A-TEST`, `Y-PACK-TESTS`, `Y-PROD-TRACE-RENAMES`, `Y-SKILL-DESKEVAL-LINK`, `Y-SYNC-REV`.
- **Wave 4 — 5 PRs:** `C-WRK`, `Y-GATE-NO-SLEEPS`, `Y-GATE-NO-TEST-IN-SRC`, `Y-PROD-STAGES-CLEANUP`, `Y-SYNC-GRD`.
- **Wave 5 — 2 PRs:** `Y-GATE-NO-SUPPRESSION`, `Y-SYNC-WRK`.
- **Wave 6 — 1 PR:** `Y-INST-ROOT`.

### Cross-Repository PR Catalog

Per-PR entries below give exact `files`, `depends_on`, `gate_class` and `Covers` IDs. `R29`, `R30`, `R31` and `R32` govern every entry and are not repeated per entry. All `verify` steps for PRs that edit graders or gates explicitly run both clean-tree pass and planted-failure refusal proofs (`SF-GATE-5`, `SF-GATE-6`); refusal tests are done in scratch worktrees (or temporary local edits restored before commit) and never left in the PR diff, with `TMPDIR` under `/dev/shm` cleaned up afterwards. Every PR runs package-level `lint`/`typecheck`/targeted tests for its touched packages (not full local suites on this shared host) and CI `static` (`build typecheck lint` plus root `//#lint`) and merge-queue `checks / check`.

Repository shorthand in catalog headers: `constitution` = `systemfsoftware/constitution` (public, base `main`); `systemfsoftware` = `systemfsoftware/systemfsoftware` (public, base `beta`); `workstation` = `systemfsoftware/workstation` (private, base `main`); this repo = `systemfsoftware/younna-ai` (private, base `main`). In upstream constitution files paths are relative to that upstream repo root; in `repos/constitution/...` they are relative to this repo root.

**Constitution upstream PRs (merge strictly in order C-STD -> C-REV -> C-GRD -> C-WRK on `constitution` `main` so each subtree pull is a descendant of the previous)**

- `C-STD` — grader-only (`systemfsoftware/constitution` `main`), files `CODING_STANDARDS.md`, `depends_on: []`, `Covers R1, R2`. Amend `SF-TST-1` to narrowest honest seam per R1 (pure decision/algorithm functions tested directly from same-package `src/**/__tests__` relative import with no new exports or subpath imports; consumer contracts via published entry; private logic via `import.meta.vitest`; adapters via port; keep last sentence that an `SF-IMP-4` type assertion is not a test and may import internal types), add `SF-IMP-5` proof-backed invariant clarification sentence, and add `SF-IMP-6` exactly scoped per R2 (recoverable Effect errors travel typed with cause kept, `die` only for broken invariants, `Workflow.make` modules handle `Result`/`Option` via total combinators without `getOrThrow`/`getOrThrowWith`/`throw` — no blanket ban on `getOrThrow`/`orDie` outside `Workflow.make` and no ban on infallible encoders). Zero private names/paths/handles. Verify: only `CODING_STANDARDS.md` changed, rule IDs unique, `SF-IMP-2` and `SF-TST-3` not reused, no dangling cross-reference, constitution CI green.
- `C-REV` — grader-only (`systemfsoftware/constitution` `main`), files `REVIEW.md`, `depends_on: [C-STD]`, `Covers R3`. Edit `REVIEW.md` What counts as a finding (lines 4–5, 15–19) to state enrolled compound packs narrow seam/placement rules within P0 limits and satisfy `SF-TST-1` review without a P1 on the same placement; edit line 74 P1 `.tst.ts` bullet to refuse `as T` other than `as const`, `@ts-expect-error`/`@ts-ignore` and explicit `any` while explicitly permitting `import { X as Y }` aliases and `as const`; keep local precedence sentence, P0 floor and all other lines unchanged; zero private tokens. Verify: only `REVIEW.md` changed, cited sections still exist, CI green.
- `C-GRD` — grader-only (`systemfsoftware/constitution` `main`), files `GRADERS.md`, `depends_on: [C-REV]`, `Covers R4`. Add the `SF-GATE-4` clarification (construct selection vs runner/framework boundaries vs exact-path asset protection) and the `SF-GATE-6` cross-reference sentence to `SF-GATE-5` non-grader cleanup first -> grader-only clean-tree enablement with pass/refusal proof; zero private tokens. Verify: only `GRADERS.md` changed, `SF-GATE-1..6` numbering and cross-references consistent, CI green.
- `C-WRK` — grader-only (`systemfsoftware/constitution` `main`, Gemini R3 confirmed `gate_class: grader-only`), files `WORKING.md`, `depends_on: [C-GRD]`, `Covers R5`. Replace only the clause `Before refactoring brownfield or untested code, commit characterization tests that pass against the unmodified code;` with `Before refactoring brownfield or untested code, commit characterization tests that pass against the unmodified code only for behaviour no type or proof already holds (SF-IMP-5) at the narrowest honest seam (SF-TST-1), never as review coverage demands on unrelated diffs;` leaving every other line byte-identical, adding no new rule ID, mentioning `SF-WRK-10` nowhere in file or task, zero private tokens. Verify: `git diff` shows only that one clause in `WORKING.md`, CI green.

**Upstream `systemfsoftware` pack and CLI PRs (base `beta`, all public-safe)**

- `B-TST-DEL` — grader-only, files `compound-packs/testing/failing-tests-are-fixed-not-weakened.md`, `depends_on: []`, `Covers R7`. Keep frontmatter; reconcile the four cases from R7 (valid failing test fixed in code never weakened; seam fault repaired; defective assertion deleted without replacement per `SF-TST-5`; property timeout fixed at input schema or single-scenario encoding deleted per `SF-TST-7` — never raising timeout, lowering draws or narrowing generator to dodge a real failure). Verify: 1 file changed, frontmatter valid, pack format CI green.
- `B-TST-CFG` — grader-only, files `compound-packs/testing/configuration-gets-no-test-and-no-gate.md`, `depends_on: []`, `Covers R7`. Narrow the ban to tests: no test asserting config values/defaults, env presence, or key lists and no mirroring config sources in behaviour tests (`SF-TST-4`), while explicitly allowing behavioural tests that inject config values and assert observable auth/session outcomes; explicitly state lint rules, CI jobs, deploy preflights and grader-integrity locks are governed by `GRADERS.md` and not banned by this testing pack. Verify: 1 file changed, frontmatter intact, CI green.
- `B-HYG-LINT` — grader-only, files `compound-packs/check-hygiene/a-lint-rule-enforces-a-decision-it-never-makes-one.md`, `depends_on: []`, `Covers R7`. Replace the "owner's call" sentence with `SF-GATE-5` grader-only task isolation plus delegated approval acceptance; replace "One occurrence earns a fix, not a rule" with types/schemas/impossible-state invariants enforcing outright without occurrence count and lint guarding unambiguous construct decisions for repeated or irreversible mistakes without R9 prose replays; clarify `SF-GATE-4` construct selection inside rule bodies coexists with runner/test boundaries and exact-path asset protection lists. Verify: 1 file changed, frontmatter intact, CI green.
- `B-HYG-CI` — grader-only, files `compound-packs/check-hygiene/ci-never-grades-the-repository-itself.md`, `depends_on: []`, `Covers R7`. Keep unchanged the planted-violation tool-testing paragraph and bans on LLM judge/calibration commits, recorded judge output, screenshots and run logs; keep the anti-duplication rule clarified to two checks catching the SAME defect on the SAME files; replace the blanket ban on CI grading docs/layout/CI timings with the R7 distinction between LLM prose/timing graders (still banned) and deterministic manifest/export/task-graph/workflow/release-age/locked-surface build-security boundary contracts (permitted). Verify: 1 file changed, frontmatter intact, CI green.
- `B-PROP-EX` — grader-only, files `compound-packs/property-testing/boundaries-and-collisions-are-constructed.md`, `compound-packs/property-testing/drawn-values-reach-the-decision.md`, `compound-packs/property-testing/workflow-properties-tie-each-decision-to-the-command.md`, `depends_on: []`, `Covers R7`. Replace every `Result.getOrThrow(...)` in the TypeScript example snippets with non-throwing `Result.match(result, { onFailure: () => false, onSuccess: (value) => ... })` (or `Result.isSuccess` where only success is asserted) matching `no-throw-in-property` fix guidance; leave prose and frontmatter unchanged. Verify: 3 files changed only in example snippets, zero `Result.getOrThrow` left, CI green.
- `B-PROP-RT` — grader-only, files `compound-packs/property-testing/properties-state-what-the-contract-claims.md`, `depends_on: []`, `Covers R7`. State that schema round-trip/encode-stability laws belong to the generated `@systemfsoftware/effect-schema-vite` (or contract) laws and hand-written property tests never re-state them, while domain decision properties test non-schema rules meeting the four conditions and codec inverse design stays governed by `codecs-round-trip-unless-no-honest-inverse-exists.md` without hand-writing schema round-trip properties. Verify: 1 file changed, frontmatter intact, no contradiction with sibling codec pack rule, CI green.
- `B-NIS` — grader-only, files `packages/oxlint-plugin/oxlint-plugin-test-discipline/package.json`, `packages/oxlint-plugin/oxlint-plugin-test-discipline/src/no-inline-suppression.ts`, `packages/oxlint-plugin/oxlint-plugin-test-discipline/src/__tests__/no-inline-suppression.test.ts`, `.changeset/nis-exclude-pathspecs.md`, `depends_on: []`, `Covers R15`. Edit `package.json` `bin["no-inline-suppression"]` to `./dist/no-inline-suppression.mjs` (verified present in packed tarball with `#!/usr/bin/env node` and relative chunk inside `dist/`); implement exact argv scan in `src/no-inline-suppression.ts` (left-to-right: `--exclude` consumes next arg or exits 2 usage error, unknown `--*` flag exits 2 usage error, other tokens are `positionalArgs`; `explicit = positionalArgs.length > 0`; `files = (explicit ? positionalArgs : await trackedSources()).filter(p => !excludedPrefixes.some(pre => p.startsWith(pre)))`; exit 2 with stderr refusal when `files.length === 0`; document flags/exit codes in header comment); extend unit tests for repeatable `--exclude` with only `--exclude` still using `trackedSources`, unknown flag exit 2, and empty corpus exit 2 rather than 0; add `.changeset/nis-exclude-pathspecs.md` with frontmatter `"@systemfsoftware/oxlint-plugin-test-discipline": patch`. Verify: build produces `dist/no-inline-suppression.mjs` with shebang, `pnpm pack` tarball contains `dist/no-inline-suppression.mjs` and its `bin` target exists inside the unpacked package, unit tests pass, planted suppression -> exit 1 with Expected/Actual/Fix, clean files -> exit 0, `--exclude` of all files -> exit 2, changeset gate on `beta` passes.

**Bend law tool upstream PR (private `workstation` repo, base `main`)**

- `W-BEND-VERIFY` — grader-only, files `pkgs/bend-tools/src/bend-laws.ts`, `pkgs/bend-tools/src/bend-laws_test.ts`, `depends_on: []`, `Covers R22`. In `runVerify` make `--ask-id` refuse whenever `diffDraft` status is `changed` or `weakened` (only all-`identical` passes draft gate) with non-zero exit and a message naming draft mismatch on the changed law rows and next step (redraft with Gemini via bend-laws workflow and refreeze, or restore recorded draft text); leave `--no-draft` behavior byte-identical and do not touch `SKILL.md` or `AGENTS.md`. Verify: run `pkgs/bend-tools` deno tests (`deno.jsonc` permissions task / nix check for bend-tools) green; fixture with `changed` draft exits non-zero on `--ask-id` while `--no-draft` on a valid core still exits 0.

**This-repo constitution subtree sync PRs (`git subtree pull` matching existing `--squash` convention from `git log --grep='Squashed' -3 -- repos/constitution`, never hand-editing pulled files)**

- `Y-SYNC-STD` — grader-only, files `repos/constitution/CODING_STANDARDS.md`, `depends_on: [C-STD]` (pull exact upstream merge commit SHA of `C-STD` on `constitution` `main` after it merges), `Covers R6`. Verify `git diff --name-only origin/main` lists only `repos/constitution/CODING_STANDARDS.md`, `git ls-files -s CODING_STANDARDS.md REVIEW.md` both `120000`, `SF-IMP-6` present, `scripts/locked-surfaces` passes, CI `static` green.
- `Y-SYNC-REV` — grader-only, files `repos/constitution/REVIEW.md`, `depends_on: [Y-SYNC-STD, C-REV]` (pull `C-REV` upstream merge SHA after `Y-SYNC-STD` merged locally), `Covers R6`. Touches only `repos/constitution/REVIEW.md`; root symlinks stay `120000`; CI `static` green.
- `Y-SYNC-GRD` — grader-only, files `repos/constitution/GRADERS.md`, `depends_on: [Y-SYNC-REV, C-GRD]`, `Covers R6`. Touches only `repos/constitution/GRADERS.md`; CI `static` green.
- `Y-SYNC-WRK` — grader-only (Gemini R3 confirmed `grader-only`), files `repos/constitution/WORKING.md`, `depends_on: [Y-SYNC-GRD, C-WRK]`, `Covers R5`. Touches only `repos/constitution/WORKING.md`; `git diff -- CLAUDE.md` empty; CI `static` green.

**Local pack and pack-pin PRs**

- `Y-PACK-PIN` — grader-only, files `.compound-engineering/config.yaml`, `depends_on: [B-TST-DEL, B-TST-CFG, B-HYG-LINT, B-HYG-CI, B-PROP-EX, B-PROP-RT]` (all six merged into `systemfsoftware` `beta`), `Covers R8`. Change `packs[0]` `ref: beta` to full 40-char beta commit SHA proven to have all 6 upstream merge commits as ancestors via `git merge-base --is-ancestor`; update line-1 header comment to state pinned to a `beta` commit SHA (`repos/systemfsoftware/compound-packs/` subtree copy stays untouched); touch zero local pack `path:` entries. Verify `packs-resolve` exits 0 returning non-empty testing/property-testing/check-hygiene roots at that SHA with merged `B-TST-CFG` text present, and `git diff` touches only `.compound-engineering/config.yaml`.
- `Y-PACK-TESTS` — grader-only, files `.compound-engineering/packs/tests/README.md`, `.compound-engineering/packs/tests/a-parser-or-helper-is-tested-by-a-table-of-examples.md`, `.compound-engineering/packs/tests/a-property-earns-its-place.md`, `.compound-engineering/packs/tests/the-export-line-picks-the-home-of-a-unit-test.md`, `depends_on: [Y-PACK-PIN, Y-SYNC-STD]`, `Covers R9`. Apply the R9 edits to the four files only (link fix to `the-export-line-picks-the-home-of-a-unit-test.md` and `a-property-earns-its-place.md`; single precedence paragraph under synced `REVIEW.md` with explicit local specializations on unit homes/workflow properties and upstream governing unspecialized points; `SF-TST-7`/`SF-TST-5` timeout/deletion wording aligned with generated round-trip law ownership; exact two-part `properties-only-for-workflows` behavior stated verbatim; expected-value provenance stated in full in `a-parser-or-helper-is-tested-by-a-table-of-examples.md` and cross-referenced from `the-export-line-picks-the-home-of-a-unit-test.md`). Verify frontmatter valid in all 4, relative README links resolve, zero `AGENTS.md#where-a-test-lives` occurrences, CI `static` green.
- `Y-PACK-DEPLOY-LINKS` — grader-only, files `.compound-engineering/packs/deploy-stacks/README.md`, `.compound-engineering/packs/deploy-stacks/a-stack-reads-only-what-an-earlier-stack-created.md`, `.compound-engineering/packs/deploy-stacks/a-stage-deploys-in-one-job.md`, `.compound-engineering/packs/deploy-stacks/deploy-jobs-take-credentials-as-inputs.md`, `depends_on: []`, `Covers R25`. Replace the four dead `DEPLOYMENT.md` links with relative `../../../packages/server/deploy-table/src/stages.ts` or `stage.ts` targets matching each bullet's claim (order comes from `stages.ts` `needs` validated by `deploysInOrder` in `stage.ts`; credentials fields match `StackSpec`/`StageDefinition` types), keeping frontmatter valid and adding no prose sections. Verify Python relative-link check finds zero missing relative targets and `DEPLOYMENT.md` grep in that pack directory is empty.
- `Y-PACK-MERGEQ` — grader-only, files `.compound-engineering/packs/merge-queue-and-runners/the-merge-queue-draft-is-the-only-gate.md`, `depends_on: []`, `Covers R23`. Replace only the exact substring `No rule waits for either.` with `Neither appears in queue_conditions as a check-success or in merge_conditions; queue_conditions only eject a failed or cancelled static or integration run.` touching no other line or file. Verify replacement matches `.mergify.yml` queue blocks verbatim (all 5 `merge_conditions` contain only `check-success = checks / check`).

**Standalone Wave-1 grader and doc fixes (disjoint single-purpose PRs)**

- `Y-CS-APP-SDK-LINK` — non-grader (Gemini R1 relabel), files `userland/app-sdk/CODING_STANDARDS.md`, `depends_on: []`, `Covers R25`. Replace `packages/app-release/scripts/pinned-set.ts` on line 7 with `packages/server/app-release-node/src/pinned-set.ts` and leave `src/server.ts` reference unchanged. Verify 1 file changed, target exists, CI `static` green.
- `Y-DOC-TRUTH` — non-grader, files `docs/explainers/what-desk-is.md`, `CONCEPTS.md`, `depends_on: []`, `Covers R26`. Apply R26 link and heading edits (first inspect `packages/contracts/desk-v1/src/` to link the exact schema file defining attempt/version bounds; `versionMarkOf` in `packages/server/desk-evidence/src/judge-record.ts` verified exported; `stacks/apps/src/desk-v1/desk-v1-service.ts` verified present; disambiguating H3 names taken from each definition body's own noun). Verify Python relative-link check over `what-desk-is.md` finds 0 broken targets, all H2/H3 strings in `CONCEPTS.md` unique, `## Account erasure` count 1, non-heading body text line count >= main's, CI `static` green.
- `Y-GATE-AFFECTED` — grader-only, files `scripts/affected-integration`, `depends_on: []`, `Covers R23`. Apply R23 `exit 1` replacements at lines 30–38 and header comment lines 4–8 update. Verify refusal proof with PATH shim making one suite's `vitest list` exit 1 (script exits non-zero, before exited 0 with dropped suite) and `jq` failure shim exits non-zero; clean checkout exits 0 and lists expected suites; `bash -n` passes; CI `static` green.
- `Y-GATE-CHECK-LOCK` — grader-only, files `scripts/check`, `depends_on: []`, `Covers R24`. Delete lines 322–325 (`if git cat-file -e "$base:scripts/locked-surfaces" ... fi`) so line 321 `fi` is adjacent to line 326 `lap merge ...`; PR body notes `scripts/locked-surfaces` script/stderr remains untouched (`denied` closed). Verify `git diff --name-only origin/main` equals only `scripts/check` and `.mergify.yml`/`scripts/settings-lock*` diffs empty, `bash -n scripts/check` passes, executable `./scripts/locked-surfaces.test` passes, CI `static` and `settings-lock` statuses green on clean PR.

**Wave-1 Bend proof task relocation PR**

- `Y-GATE-BEND-TEST` — grader-only, files `packages/server/address-rotation-core/package.json`, `packages/server/archive-block-core/package.json`, `packages/server/desk-grading-core/package.json`, `packages/server/free-edits-core/package.json`, `packages/server/free-trial-core/package.json`, `packages/server/home-core/package.json`, `packages/server/plan-margin-core/package.json`, `packages/server/quote-hearing-core/package.json`, `packages/server/reading-versions-core/package.json`, `packages/server/telemetry-volume-core/package.json`, `packages/server/type-check-queue-core/package.json`, `packages/server/week-holds-core/package.json`, `packages/toolchain/obfuscator-core/package.json`, `depends_on: []`, `Covers R21`. Apply exact `scripts.build` and `scripts.test` values from R21 to these 13 files only (`pnpm-lock.yaml` unchanged because only `scripts` change). Verify per package `build` succeeds producing `dist/Core.mjs` without proofs and `test` prints `ALL PROOFS CHECK`, and in a `/dev/shm` scratch copy altering `LAWS.bend` or weakening a law expectation makes `test` exit non-zero; confirm CI full-queue `test` gate runs them on `checks / check`.

**Test-discipline pin and Wave-1 test-location cleanups**

- `Y-GATE-TESTDISC-PIN` — grader-only, files `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packages/toolchain/oxlint-preset/package.json`, `depends_on: [B-NIS]` plus external release condition in R14 (release PR merged on `beta` and npm V published), `Covers R14`. Never guess V: `npm view @systemfsoftware/oxlint-plugin-test-discipline dist-tags --json` and `npm pack` into `/dev/shm` to select V whose tarball `bin` is `./dist/no-inline-suppression.mjs` and which supports `--exclude` (and carries beta.11 `lanesOf` / `#1505` lane fixes). Set `"@systemfsoftware/oxlint-plugin-test-discipline": "<V>"` and `"@systemfsoftware/oxlint-config-recommended@11.0.0-beta.4>@systemfsoftware/oxlint-plugin-test-discipline": "<V>"` in `pnpm-workspace.yaml` `overrides` (leaving `minimumReleaseAge` and `minimumReleaseAgeExclude` untouched), add `"@systemfsoftware/oxlint-plugin-test-discipline": "<V>"` to `packages/toolchain/oxlint-preset/package.json` `devDependencies`, regenerate lockfile via `pnpm install --ignore-scripts --lockfile-only`, and do NOT touch `oxlint-preset/src/index.ts`, `whole-tree.ts` or `deploy-table` files. Verify `settings-lock` release-age passes, `./packages/toolchain/oxlint-preset/node_modules/.bin/no-inline-suppression` exists and runs via its built `.mjs` from repo root cwd on a clean tracked file argument, CI `static` package lints pass on clean tree with 0 new errors.
- `Y-PROD-INT-MOVE` — non-grader, `depends_on: []`, `Covers R10`. `git mv` these 9 pairs (each `<old> -> <new>`), rewriting relative imports for one shallower directory depth (`../x.js` -> `../src/x.js`, `../../x.js` -> `../x.js`, `./__fixtures__/x.js` -> `../src/__tests__/__fixtures__/x.js`, `./lib/...` -> `../src/__tests__/lib/...`, `#...` and package imports unchanged):
  - `stacks/billing/src/__tests__/account-pause.integration.test.ts` -> `stacks/billing/tests/account-pause.integration.test.ts`
  - `stacks/billing/src/__tests__/affiliate-approval.integration.test.ts` -> `stacks/billing/tests/affiliate-approval.integration.test.ts`
  - `stacks/billing/src/__tests__/affiliate-commission.integration.test.ts` -> `stacks/billing/tests/affiliate-commission.integration.test.ts`
  - `stacks/billing/src/__tests__/desk-subscription.integration.test.ts` -> `stacks/billing/tests/desk-subscription.integration.test.ts`
  - `stacks/billing/src/__tests__/extra-usage.integration.test.ts` -> `stacks/billing/tests/extra-usage.integration.test.ts`
  - `stacks/billing/src/__tests__/included-usage.integration.test.ts` -> `stacks/billing/tests/included-usage.integration.test.ts`
  - `stacks/billing/src/__tests__/plan-lift.integration.test.ts` -> `stacks/billing/tests/plan-lift.integration.test.ts`
  - `stacks/billing/src/__tests__/stripe-deliveries-never-change-a-plan.integration.test.ts` -> `stacks/billing/tests/stripe-deliveries-never-change-a-plan.integration.test.ts`
  - `stacks/type-checker/src/__tests__/checker.integration.test.ts` -> `stacks/type-checker/tests/checker.integration.test.ts`

  Union of touched files = exactly the 9 old and 9 new paths above (18 paths) and zero other paths. Verify both stacks' typecheck, unit `test`, lint, and integration `vitest list --project integration` listing all 9 at `tests/` paths (plus CI `test:integration` on merge queue).
- `Y-PROD-SCHEMA-RENAMES` — non-grader, `depends_on: []`, `Covers R11`. Pure `git mv` with byte-identical contents (`git diff --find-renames` 100%) on these 8 pairs:
  - `packages/contracts/apps/src/home/__tests__/page.schema.test.ts` -> `packages/contracts/apps/src/home/__tests__/page-content.test.ts`
  - `packages/contracts/type-check/src/__tests__/type-check.schema.test.ts` -> `packages/contracts/type-check/src/__tests__/type-check-request.test.ts`
  - `packages/server/agent/src/home/__tests__/advice-words.schema.test.ts` -> `packages/server/agent/src/home/__tests__/advice-words-check.test.ts`
  - `packages/server/agent/src/home/__tests__/check-page.schema.test.ts` -> `packages/server/agent/src/home/__tests__/check-page-rules.test.ts`
  - `packages/server/agent/src/home/__tests__/story-lines.schema.test.ts` -> `packages/server/agent/src/home/__tests__/story-line-faults.test.ts`
  - `stacks/apps/src/home/__tests__/pick-pages.schema.test.ts` -> `stacks/apps/src/home/__tests__/pick-pages-core.test.ts`
  - `tooling/builder-evals/src/home/__tests__/morning.schema.test.ts` -> `tooling/builder-evals/src/home/__tests__/morning-invariants.test.ts`
  - `tooling/builder-evals/src/home/__tests__/runner.test.ts` -> `tooling/builder-evals/src/home/__tests__/summarize-attempts.test.ts`

  Zero config/manifest edits and zero content deletions (16 path entries above = exact union). Verify targeted unit `vitest run` on the 8 renamed files passes with `TMPDIR` in `/dev/shm`, `younna/unit-test-home` and `younna/unit-test-no-io` report 0 findings on new paths, and plugin `no-test-file-in-src` evaluated directly on new paths reports 0.
- `Y-PROD-TRACE-RENAMES` — non-grader, `depends_on: [Y-GATE-TESTDISC-PIN]`, `Covers R11`. Pure `git mv` byte-identical renames of 3 files to the exact target names below (`REFUSED_LANE_WORDS` on upstream beta.11 is verified to be `{integration, conformance, differential, trace, runner, e2e}`, and segment before `.test` for each target is its full hyphenated stem which is not in that set, so all three pass `isPlainUnitTestBasename`; assert again with installed V's helper at build time):
  - `packages/server/worker-telemetry/src/__tests__/queue-workflow-spans.trace.test.ts` -> `packages/server/worker-telemetry/src/__tests__/queue-workflow-spans.test.ts`
  - `packages/server/worker-telemetry/src/__tests__/trace-sampling.trace.test.ts` -> `packages/server/worker-telemetry/src/__tests__/trace-sampling.test.ts`
  - `stacks/market-history/indexer/src/__tests__/otlp-trace-bridge.trace.test.ts` -> `stacks/market-history/indexer/src/__tests__/otlp-trace-bridge.test.ts`

  Zero config edits (6 paths in the 3 pairs above are the exact union). Verify both packages' targeted unit tests pass, scratch oxlint config turning only `no-test-file-in-src` to error for the 3 new paths reports 0 findings, and `unit-test-no-io` reports 0 findings.

**Non-grader source suppression and cast burn-down (`Y-PROD-SUPPRESSIONS-*`)**

Every entry below touches ONLY its listed source files (zero `package.json`/tsconfig/oxlint config edits) and follows R16's exact repair methods and no-new-suppression/no-new-cast rules. Each verifies package `lint`, `typecheck` and targeted unit `vitest run` pass plus 0 disable comments, `as unknown as` and `@ts-expect-error` remaining in its listed files.

- `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1` — non-grader, `depends_on: []`, `Covers R16`. Files `packages/contracts/markets-v1/src/snapshot.ts`, `packages/contracts/markets/src/catalog/market-catalog.ts`, `packages/contracts/shared/src/freeze-compare.ts`, `packages/contracts/shared/src/snapshot.ts`, `packages/contracts/shared/src/unimplemented.ts`, `packages/server/control-plane-db/src/better-auth-schema.ts`, `packages/server/edge-routing-support/src/firewall-rule.ts`, `packages/server/edge-routing-support/src/redirect-rule.ts` (8 files).
- `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2` — non-grader, `depends_on: []`, `Covers R16`. Files `packages/server/edge-routing-support/src/zone-bot-management.ts`, `packages/server/markets-pg/src/history/market-identity.ts`, `packages/server/posthog/src/posthog-feature-flag.ts`, `packages/server/posthog/src/posthog-project.ts`, `packages/server/session-auth/src/mcp-access-token.ts`, `packages/server/session-auth/src/request-scope.ts`, `packages/server/worker-iac-deploy/src/response-headers-rule.ts`, `stacks/apps/src/app-threads/app-threads-store.ts` (8 files).
- `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3` — non-grader, `depends_on: []`, `Covers R16`. Files `stacks/apps/src/shared-app-room/shared-app-room.ts`, `stacks/builder/src/account/builder-account-storage.ts`, `stacks/connections/src/rpc/serving.ts`, `stacks/markets/src/bindings.ts`, `stacks/markets/src/store/demand-queue.ts`, `stacks/markets/src/v1/asks.ts`, `stacks/markets/src/v1/catalog.ts`, `stacks/markets/src/v1/newest-entry.ts` (8 files).
- `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4` — non-grader, `depends_on: []`, `Covers R16`. Files `stacks/markets/src/v1/request-reads.ts`, `stacks/markets/src/v1/row-encoding.ts`, `stacks/platform/src/email-sign-in/email-otp-api.ts`, `stacks/public-site/src/__tests__/__fixtures__/story-world/rpc-stand-in.ts` (4 files; `rpc-stand-in.ts` is a fixture helper not a `.test.ts` file so `no-test-file-in-src` never selects it).
- `Y-PROD-SUPPRESSIONS-OTHER-1` — non-grader, `depends_on: []`, `Covers R16`. File `stacks/apps/src/operator-view/operator-view-store.ts` (pipeable overloads per `effecttsgo/missing-pipeable-signature` diagnostic).
- `Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1` — non-grader, `depends_on: []`, `Covers R16`. Files `stacks/apps/src/desk-v1/desk-v1-ambient-code.ts`, `stacks/builder/src/agent/missing-import.ts`, `stacks/builder/src/language-model/xai-plan-language-model.ts`, `stacks/markets/src/v1/markets.ts`, `stacks/markets/src/v1/news.ts`, `stacks/platform/src/auth/index.ts`, `userland/saved-app-template/starter/src/data/day-weather.ts`, `userland/saved-app-template/starter/src/data/hooks.ts` (8 files). Additionally apply R16 standalone `typecheck` verification for the 2 starter files via their nested `userland/saved-app-template` workspace (installing only in a `/dev/shm` copy if runner lacks starter `node_modules`, never modifying tracked lockfiles) and root `./node_modules/.bin/oxlint` check on starter paths, plus normal package checks on the 6 workspace package files.

**Other non-grader cleanups**

- `Y-PROD-WF-GETORTHROW` — non-grader, files `packages/server/agent/src/render/check-render.workflow.ts`, `packages/server/app-space/src/observe-declared-read.workflow.ts`, `packages/server/indexer-sources/onchain-token/src/capture-token.workflow.ts`, `packages/server/markets-core/src/regime/derive-regime.workflow.ts`, `depends_on: []`, `Covers R13`. Replace `:159` `Option.getOrThrow` via `Option.match` to typed decision/fault; replace `:64` `S.encodeResult(S.fromJsonString(S.String))` unwrap with non-throwing `Result.match` (or exact total `JSON.stringify` on `S.String` value after verifying equivalence); sequence 3 `command` `Result.getOrThrow` at `:56-77` preserving existing `faultOf`/`decide` first-fault order with `Result.all` or ordered sequencing then `Result.match` into existing failure variant; replace `:51` `Option.getOrThrow(S.decodeOption(S.DateTimeUtcFromMillis)(0))` with a verified non-throwing non-`unsafe` `DateTime.Utc` constructor from `effect` (`DateTime.d.ts` checked at build time, no `getOrThrow`). Verify 4 packages' typecheck/lint/unit tests pass, 0 `getOrThrow`/`orDie` in the 4 files, existing `capture-token` tests pass unchanged on all fault cases, and 0 `throw` added.
- `Y-PROD-NO-SLEEPS-CLEANUP` — non-grader, files `packages/server/worker-primitives/src/__tests__/hosted-object.test.ts`, `stacks/apps/src/shared-app-room/__tests__/shared-app-room.test.ts`, `stacks/billing/tests/the-deployed-billing-worker.integration.test.ts`, `stacks/builder/tests/builder-settings-and-pictures.integration.test.ts`, `stacks/connections/tests/app-connectors.integration.test.ts`, `stacks/home-writer/tests/writer.integration.test.ts`, `depends_on: []`, `Covers R20`. Apply R20 sleep replacement only in test files (verify exact `no-sleeps` matches first; never delete assertions or add sleep allowlists). Verify targeted unit/integration tests of touched packages pass (CI `test`/`test:integration` for Worker stack suites per heavy-CI allowance) and `no-sleeps` rule run over touched files reports 0 findings.
- `Y-GATE-DEPLOY-TSTYCHE` — grader-only, files `packages/server/deploy-table/package.json`, `packages/server/deploy-table/test-types/tsconfig.json`, `packages/server/deploy-table/test-types/tsconfig.test.json`, `packages/server/deploy-table/test-types/stages.tst.ts`, `pnpm-lock.yaml`, `depends_on: [Y-GATE-TESTDISC-PIN]`, `Covers R17`. Apply R17 exact configs and 2 `tstyche` tests importing `type FaultMode, type FaultModesOf, deploysInOrder` from `../src/stage.js` (first assertion form chosen and verified on `stage.ts:10` where `FaultModesOf<'prod'>` is `never` and shown to fail when `FaultModesOf<'prod'>` is widened to `FaultMode`; second `expect(deploysInOrder).type.not.toBeCallableWith({ apps: { needs: ['billing'] }, billing: { needs: ['apps'] } })`). Verify clean-tree `pnpm --filter @younna/deploy-table typecheck` exit 0, scratch refusal on widening prod `FaultModesOf` and on removing cycle constraint (restored before commit so diff has 0 `src/` changes), CI green.
- `Y-PROD-STAGES-CLEANUP` — non-grader, files `packages/server/deploy-table/src/stages.ts`, `depends_on: [Y-GATE-DEPLOY-TSTYCHE]`, `Covers R16, R17`. Delete `stages.ts` lines 449–454 two inline `@ts-expect-error` blocks and remove `ProductionFaultModes` alias and `FAULT_MODE_NAMES` import only if unused elsewhere in file. Verify `deploy-table` typecheck (`effect-tsgo ... && tstyche`) and lint pass, all first-party non-test non-`test-types` `.ts` files now contain 0 `@ts-expect-error`/`@ts-ignore`, and `git diff` touches only `stages.ts`.

**Grader enablement PRs (all run after their cleanups on main per DAG)**

- `Y-GATE-NO-TEST-IN-SRC` — grader-only, files `packages/toolchain/oxlint-preset/src/index.ts`, `depends_on: [Y-GATE-TESTDISC-PIN, Y-PROD-INT-MOVE, Y-PROD-SCHEMA-RENAMES, Y-PROD-TRACE-RENAMES]`, `Covers R12`. Apply R12 exact removals only. Clean-tree proof: CI `turbo run lint` / package lint runs green with 0 allowlists. Refusal proof in scratch worktree: planted `src/__tests__/tmp-lane.integration.test.ts`, `tmp-name.schema.test.ts`, and `tmp-plain.test.ts` outside `__tests__` fail oxlint citing `no-test-file-in-src` with placement fix; temp files deleted.
- `Y-GATE-WF-ERRORS` — grader-only, files `packages/toolchain/oxlint-plugin/src/no-throwing-unwrap-in-workflow.ts`, `packages/toolchain/oxlint-plugin/src/__tests__/no-throwing-unwrap-in-workflow.test.ts`, `packages/toolchain/oxlint-plugin/src/index.ts`, `packages/toolchain/oxlint-preset/src/whole-tree.ts`, `depends_on: [Y-PROD-WF-GETORTHROW]`, `Covers R13`. Rule resolves `Workflow` import binding from the exact package specifier used by `capture-token.workflow.ts` (confirm and hardcode tested real specifier in rule code) and applies only to modules calling that binding's `Workflow.make`, reporting `getOrThrowInWorkflow` on `Result`/`Option` `getOrThrow`/`getOrThrowWith` (namespace and named imports resolved) and `throwInWorkflow` on `ThrowStatement`, both with Expected/Actual/Fix naming total combinators; enabled at `'error'` in `whole-tree.ts` `**/*` rules. RuleTester cases cover valid combinators in `Workflow.make`, invalid `Result.getOrThrow` in `Workflow.make`, invalid aliased `W.make` + `Option.getOrThrow`, non-workflow `getOrThrow` valid, and `Workflow.make` `throw` invalid vs non-workflow `throw` valid. Verify plugin unit tests green, full package lint clean on tree (proof cleanup merged first), planted `Workflow.make` `getOrThrow` fails with printed Expected/Actual/Fix message recorded in PR body.
- `Y-GATE-EFFECT-MISSING` — grader-only, files `packages/toolchain/oxlint-preset/src/whole-tree.ts`, `depends_on: [Y-GATE-WF-ERRORS]`, `Covers R19`. Delete only the two `'off'` lines named in R19 from `tsgoRulesOff`. Clean-tree proof via CI `turbo run lint` green on PR (heavy local run not required by `SF-GATE-5` CI clause); refusal proof on a scratch Effect file per `effecttsgo/missing-effect-context` rule test pattern with real printed message recorded in PR body. `git diff` shows only 2 lines removed.
- `Y-GATE-NO-SLEEPS` — grader-only, files `packages/toolchain/oxlint-preset/src/whole-tree.ts`, `depends_on: [Y-GATE-EFFECT-MISSING, Y-PROD-NO-SLEEPS-CLEANUP]`, `Covers R20`. Add only `'younna/no-sleeps': 'error',` to the existing `files: ['**/*.{ts,tsx,mts,cts}']` rules map. Clean-tree proof includes targeted oxlint run on `packages/toolchain/oxlint-plugin` (confirming `no-sleeps.test.ts` string literals do not trigger `CallExpression` visitor) and CI `turbo run lint` green; refusal proof on scratch test file with `await page.waitForTimeout(100)` and `Effect.sleep('1 second')` producing printed replacement messages; `git diff` adds 1 line.
- `Y-GATE-NO-SUPPRESSION` — grader-only, files `package.json`, `depends_on: [Y-GATE-TESTDISC-PIN, Y-PROD-STAGES-CLEANUP, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4, Y-PROD-SUPPRESSIONS-OTHER-1, Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1]`, `Covers R18`. Add only the exact `lint:suppressions` script string from R18 to root `package.json` `scripts`. Clean-tree proof: `pnpm run lint:suppressions` at repo root exits 0 over ~9,193 tracked files outside `repos/` and `vendor/`. Refusal proofs in a scratch worktree: `git add` a new `.ts` file with `// oxlint-disable-next-line typescript/no-explicit-any` and `any` -> exits 1 with Expected/Actual/Fix naming file/line (removed afterwards, exit returns to 0); run binary with `--exclude packages/` -> exits 2 on zero remaining files. CI `static` (`//#lint` via `--filter=//`) green.

**Single-purpose instruction PRs**

- `Y-INST-WRITE-A-TEST` — non-grader-instruction, files `.omp/rules/write-a-test.md`, `depends_on: [Y-SYNC-STD]`, `Covers R28`. Replace body paragraphs per R28 with the single compact deferral paragraph, leaving `description`, `condition`, `scope`, `interruptMode`, `repeatMode` frontmatter byte-identical. Verify frontmatter `git diff` empty and CI `static` green.
- `Y-SKILL-DESKEVAL-LINK` — non-grader-instruction, files `.claude/skills/desk-evals/SKILL.md`, `depends_on: [Y-SYNC-STD]`, `Covers R25`. Edit only line 50 per R25 (line 49 `stacks/platform/scripts/` stays — verified directory exists on `origin/main`). Verify both cited paths `.compound-engineering/packs/tests/` and `stacks/apps/tests/apps-record-worker.integration.test.ts` exist, zero `AGENTS.md` reference remains on line 50, diff touches only line 50.
- `Y-INST-ROOT` — non-grader-instruction, files `AGENTS.md`, `depends_on: [Y-SYNC-STD, Y-SYNC-WRK, Y-GATE-WF-ERRORS]`, `Covers R27`. Apply the five exact replacements (`ag_new` candidate = 4,309 bytes, locked-surfaces block byte-identical):
  1. Line 3: replace the sentence starting `It ships a test only where no type can hold the rule:` and ending `overrides the vendored \`ce-debug\` proposal-only clause.`(the whole sentence containing`(\`SF-IMP-4\`, \`OPS-4\`)`) with`Type refusals and their \`tstyche\` assertions follow \`SF-IMP-4\`; whether a runtime test is warranted follows \`SF-IMP-5\` (no integration test for what a type or proof closes, and never propose a test in review per \`REVIEW.md\`); homes follow \`.compound-engineering/packs/tests/\` (existing file before new).`
  2. In `## Userland`: replace `Read the \`CODING_STANDARDS.md\` and \`AGENTS.md\` in its own folder first; they win over this file about userland.`with`Read \`AGENTS.md\` and \`CODING_STANDARDS.md\` in \`userland/kit/\` or \`userland/app-sdk/\` first; they win over this file about their package.`
  3. Replace `## Errors travel up` body (from after heading to next `##`) with: `Failures travel as typed errors with cause kept (\`SF-IMP-6\`); no \`getOrThrow\` or \`throw\` in \`Workflow.make\` modules (lint). Optional work uses \`bestEffort\`; \`die\` is for broken invariants.`In the PR body, quote verbatim the replaced`AGENTS.md`sentence`No``orDie`,`getOrThrow`or`throw`;`die``only for our own broken invariant.`and name the`C-STD`merge SHA and`Y-SYNC-STD`merge SHA proving`SF-IMP-6`already landed in`repos/constitution/CODING_STANDARDS.md` before this narrowing.
  4. Replace `` `deploy-stacks/a-stage-deploys-in-one-job.md` `` with `` `.compound-engineering/packs/deploy-stacks/a-stage-deploys-in-one-job.md` ``.
  5. Insert immediately before `## Locked surfaces` the line `Rules: \`repos/constitution/WORKING.md\`.` followed by one blank line (no Bend sentence added).

  Verify `C-STD` and `Y-SYNC-STD` are merged to `origin/main` and `SF-IMP-6` is present in `repos/constitution/CODING_STANDARDS.md`, `./scripts/agents-length origin/main` exit 0 (`wc -c` after <= merge-base), `## Locked surfaces` to `## Zero customers` byte-identical to `origin/main`, `git diff -- CLAUDE.md` empty, `scripts/locked-surfaces` and `./scripts/locked-surfaces.test` pass, CI `static` green.

### Key Flows

- F1. Grader enablement without regressing or weakening in-flight work
  - **Trigger:** A lint or suppression gate needs turning on or tightening.
  - **Actors:** Non-grader cleanup PR author, grader-only PR author, Mergify merge queue.
  - **Steps:** Non-grader cleanup PRs fix code or relocate tests without editing grader config and merge to `main` first; only then does the `grader-only` PR remove the preset `'off'` override or add the root `lint:*` script holding nothing else; PR clean-tree CI passes and scratch planted case refuses.
  - **Covers R12, R13, R14, R17, R18, R19, R20, R29**
- F2. Law or pack text change crossing public and private repository boundaries
  - **Trigger:** A rule in `constitution` or a `beta` compound pack conflicts with another rule or local code.
  - **Actors:** Public upstream PR, Mergify on each repo, subtree/pin sync PR.
  - **Steps:** Public-safe upstream PR merges on its upstream branch; for `constitution`, four serial `git subtree pull` PRs bring one changed file at a time into `repos/constitution/`; for `beta` packs, `Y-PACK-PIN` pins one 40-char SHA containing all six merges and only then `Y-PACK-TESTS` specializes local rules under the synced `REVIEW.md`.
  - **Covers R1, R3, R4, R5, R6, R7, R8, R9**
- F3. CI gating over integration listing and locked files
  - **Trigger:** A PR hits a `vitest list` failure or a future owner-ordered task names a locked-surface change.
  - **Actors:** `static.yml`, `scripts/affected-integration`, `settings-lock` workflow, Mergify.
  - **Steps:** Listing failure exits 1 and fails `static` (`-check-failure = static` ejects from all 5 queues); ordinary PRs pass `locked-surfaces` through main's `settings-lock` status in `queue_conditions`; after `Y-GATE-CHECK-LOCK` removes the duplicate copy from `scripts/check`, `merge_conditions` still checks only `checks / check` and `queue_conditions` retains its `or approved-reviews-by = ryanleecode` alternative without touching `.mergify.yml` or `scripts/locked-surfaces`.
  - **Covers R23, R24, R30**

### Acceptance Examples

- AE1. Empty suppression corpus refuses to pass
  - **Covers R15, R18.**
  - **Given/When/Then:** Given `lint:suppressions` green on main; when a tracked `.ts` file adds `// oxlint-disable-next-line typescript/no-explicit-any`; then `pnpm run lint:suppressions` exits 1 naming file and line, and removing the directive returns exit 0. When the binary is invoked with `--exclude` prefixes that exclude every tracked file (or `--exclude packages/`), it writes a refusal to stderr and exits 2, never 0.
- AE2. Throwing unwrap refused only inside `Workflow.make` modules
  - **Covers R2, R13.**
  - **Given/When/Then:** Given a module importing `Workflow` and calling `Workflow.make`, when it calls `Result.getOrThrow`, `Option.getOrThrow` or `throw new Error(...)`, then oxlint fails with the specific Expected/Actual/Fix rule message naming `Result.match`/`Option.match` (or typed failure variant); given a module that does not call `Workflow.make`, when it calls `Result.getOrThrow` or `throw`, then this rule does not fire.
- AE3. Integration listing error ejects PR from queue
  - **Covers R23.**
  - **Given/When/Then:** Given a PR touching a stack suite, when `vitest list` exits 1 or emits non-array output that breaks `jq`, then `scripts/affected-integration list` exits non-zero so the `static` job fails and `.mergify.yml`'s existing `-check-failure = static` condition keeps the PR out of every merge queue; when `vitest list` succeeds, then affected suites are emitted and script exits 0.
- AE4. Type refusal holds continuously after `stages.ts` cleanup
  - **Covers R16, R17.**
  - **Given/When/Then:** Given `Y-GATE-DEPLOY-TSTYCHE` merged on `main`, when `Y-PROD-STAGES-CLEANUP` deletes `stages.ts` lines 449–454, then `pnpm --filter @younna/deploy-table typecheck` runs both `effect-tsgo` and `tstyche` and passes, and any future widening of `FaultModesOf<'prod'>` or cyclic `needs` acceptance fails `tstyche` in `typecheck` and `static`.
- AE5. Suppression/cast burn-down never games the gate
  - **Covers R16, R29.**
  - **Given/When/Then:** Given a source file in `Y-PROD-SUPPRESSIONS-*` containing `as unknown as` or `oxlint-disable-next-line`, when the cleanup PR opens, then every line of that file is free of those strings, `git diff` changes only the listed source files, and package lint/typecheck/unit tests pass without adding `any` or new exports for tests.
- AE6. Ordinary locked-surface edits still fail after `Y-GATE-CHECK-LOCK`
  - **Covers R24, R30.**
  - **Given/When/Then:** Given `Y-GATE-CHECK-LOCK` merged on `main`, when a normal PR edits `scripts/locked-surfaces` or `scripts/locked-surfaces.test`, then main's `settings-lock` status fails and `queue_conditions` without `ryanleecode` approval keeps it out of the queue, while this contract itself contains no such PR.
- AE7. Bend proofs run in cached `test` task and not artifact build
  - **Covers R21.**
  - **Given/When/Then:** Given `Y-GATE-BEND-TEST` merged, when `build` script of one of the 13 standalone core packages runs, then it compiles `dist/Core.mjs` without invoking `bend PROOF.bend --verdict`; when `test` script of that package runs (directly or via `turbo run test`), then it verifies `LAWS.bend` sha256 against `FREEZE.json` and prints `ALL PROOFS CHECK`, exiting non-zero on a tampered law or failed proof so merge-queue `checks / check` fails.

### Scope Boundaries

**Explicitly leave-alone items (ruled `leave-alone`, zero local PRs):**

- `C7` local law: full `SF-TST-5` and `SF-TST-7` already settle test deletion and timeout triage locally. Upstream `B-TST-DEL` aligns `beta` pack prose and `Y-PACK-TESTS` (under R9/C8) aligns one ambiguous pack timeout sentence; no separate local C7 law PR.
- `C11` migration-exemption prose: boundary BDD tests (Worker, database, peer, timing) are already lawful under `SF-IMP-5`; no ad-hoc exemption note is added.
- `C14` root `lint:*` deduplication: `lint:import-names` runs `.oxlintrc.boundaries.json` boundary fences, `lint:userland` runs distinct userland UI/story rules, and `lint:loose-files` covers `.github`/`.claude` outside package presets — these rule sets are not duplicates of `turbo run lint` and are not merged.
- `C22` Bend placement prose in `AGENTS.md`: `bend-laws` skill owns law-kind and placement rules; no Bend paragraph is added to byte-capped `AGENTS.md` (per owner leave-existing-Bend ruling and `no-prose` single home).
- `C25` starter workspace/CI wiring: `userland/saved-app-template/starter/AGENTS.md`, `.github/workflows/*`, root `pnpm-workspace.yaml` globs and `scripts/check` starter checks stay untouched (starter belongs to the nested `userland/saved-app-template` baseline pnpm workspace installing from Younna's registry, and its "save does not type-check" sentence is accurate of save-time checks while `type-checker` runs in the build loop and pauses under `Shut-out`). Only starter's 3 `as unknown as` casts in `src/data/` are cleaned under R16 (`Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1`). Round 2's proposed extra non-Turbo CI `tsc` workflow step is dropped.
- `C26` `scripts/check` structural rewrite: the 732-line orchestrator stays structurally untouched outside the 4-line duplicate `locked-surfaces` removal in R24 and keeps its TS377 display filter per R19.
- `platform-worker-declared-by-stead` (part of C19) and `worker-declared-by-alchemy`: both stay enabled and unchanged (former refuted because `steadWorker` exists at `packages/server/worker-iac/src/stead-worker.ts:86` and rule already passes clean at `'error'` in `whole-tree.ts`; names are not renamed under leave-existing rules).
- `effecttsgo/unstable-api-usage` and existing test contents: stays `'off'`; renames in R11 are byte-identical with zero deletion of `survivesRoundTrip` or any existing assertion; existing Bend cores in `stacks/billing` `codegen` and `userland/kit/scripts/picture-core.ts` stay where they are.

**Denied-closed items (`denied-closed` and locked surfaces: no PR, no owner question, no wait):**

- `scripts/locked-surfaces` (`denied: scripts/locked-surfaces`): locked surface — non-backticked list parsing, path-existence checks and stderr override wording are never edited or proposed as PRs.
- `scripts/locked-surfaces.test` (`denied: scripts/locked-surfaces.test`) and `stacks/builder/test-types/the-builder-acts-through-code-mode.tst.ts` (`denied: stacks/builder/test-types/the-builder-acts-through-code-mode.tst.ts`): locked surfaces — untouched by every PR.
- `scripts/settings-lock`, `scripts/settled-settings.json`, `scripts/settings-lock-status`, `.github/workflows/settings-lock.yml`: locked `unchanged` in `settled-settings.json` — untouched by every PR.
- `.mergify.yml` (locked `merge-queue` conditions setting): untouched by every PR; `merge_conditions` remain solely `check-success = checks / check`.

**Other out-of-scope items:**

- Broad Effect-wide ban on `getOrThrow`/`orDie` outside `Workflow.make` decision modules, or on infallible encoders.
- CI/devshell `bend-laws-tools verify --no-draft` wiring in `nix/flake.nix` or `scripts/check-tools`, and any Nix flake input pointing at private `systemfsoftware/workstation`.
- R9 blinded prose replays on type or lint rules (`no-prose` R9 governs surviving prose only); new package READMEs or markdown files under package directories; removing root `CODING_STANDARDS.md`/`REVIEW.md` symlinks or changing `CLAUDE.md` imports.

### Cross-Repository Wave-1 Pass

The nine cross-repo Wave-1 PRs below are **active work in this run** (`depends_on: []` in their own repositories), executed in this session's cross-repo pass in their own repository worktrees (outside `ce-work`'s single-repo Return-to-Caller commit chain, per KTD3 and Packaging bet 3). Their full file lists, dependency edges, approaches, and verification live verbatim in `### Cross-Repository PR Catalog` and `### Requirements`. Each is opened as its own PR (never mixed with local `younna-ai` PRs and never touching `younna-ai` grader files alongside non-grader files), reviewed and approved through its repository's `pr_review` gate (subject to the standing GitHub-refusal reporting rule), with CI driven to a decided state. None is deferred to a later run:

- **Cross-repo Wave-1 PRs (9 PRs, `depends_on: []` in their own repositories, different checkout from this repo):**
  - `C-STD` (`systemfsoftware/constitution` `main`): executed in the cross-repo pass in a fresh clone at `/srv/projects/constitution` with a `wt` branch off `origin/main`. Its merge is also a merge-before-start gate on `C-REV` and `Y-SYNC-STD`.
  - `B-HYG-CI`, `B-HYG-LINT`, `B-NIS`, `B-PROP-EX`, `B-PROP-RT`, `B-TST-CFG`, `B-TST-DEL` (`systemfsoftware/systemfsoftware` `beta`): executed in the cross-repo pass as seven independent `wt` worktrees from `/srv/projects/systemfsoftware` based on `origin/beta`. They touch disjoint files (verified). `B-NIS` must additionally merge with its beta changesets release PR and publish npm version V before `Y-GATE-TESTDISC-PIN` can start.
  - `W-BEND-VERIFY` (`systemfsoftware/workstation` `main`): executed in the cross-repo pass in a separate `wt` worktree from `/srv/projects/workstation` based on `origin/main`, never touching the pre-existing WIP in `/srv/projects/workstation`'s main checkout.

### Deferred to Follow-Up Work

Items below are planned work of this contract, not product non-goals. Each is excluded from active `## Implementation Units` for one reason: its start wait is a merge or external release that cannot clear inside this non-merging `lfg` run. Their full file lists, dependency edges, approaches, and verification live verbatim in `### Cross-Repository PR Catalog` and `### Requirements`, and their execution order is waves 2–6 in `### Build Waves`.

- **Merge-gated Waves 2–6 (21 PRs in and out of this repo whose `depends_on` are merge-before-start waits):** every ID below waits for its named predecessor PRs to merge to their target base branches. `Y-GATE-TESTDISC-PIN` additionally waits for `B-NIS` changesets release PR merge on `beta` and published npm version V, and `Y-PACK-PIN` waits for a concrete 40-char commit on `origin/beta` carrying all six merged `B-*` commits. All per-node `depends_on` match `### Cross-Repository PR Catalog` exactly. None may be built by pretending an unmerged gate or unpublished npm version is already live.
  - **Wave 2 (5):** `C-REV` (`depends_on: [C-STD]`), `Y-GATE-TESTDISC-PIN` (`depends_on: [B-NIS]` plus npm V), `Y-GATE-WF-ERRORS` (`depends_on: [Y-PROD-WF-GETORTHROW]`), `Y-PACK-PIN` (`depends_on: [B-TST-DEL, B-TST-CFG, B-HYG-LINT, B-HYG-CI, B-PROP-EX, B-PROP-RT]`), `Y-SYNC-STD` (`depends_on: [C-STD]`).
  - **Wave 3 (8):** `C-GRD` (`depends_on: [C-REV]`), `Y-GATE-DEPLOY-TSTYCHE` (`depends_on: [Y-GATE-TESTDISC-PIN]`), `Y-GATE-EFFECT-MISSING` (`depends_on: [Y-GATE-WF-ERRORS]`), `Y-INST-WRITE-A-TEST` (`depends_on: [Y-SYNC-STD]`), `Y-PACK-TESTS` (`depends_on: [Y-PACK-PIN, Y-SYNC-STD]`), `Y-PROD-TRACE-RENAMES` (`depends_on: [Y-GATE-TESTDISC-PIN]`), `Y-SKILL-DESKEVAL-LINK` (`depends_on: [Y-SYNC-STD]`), `Y-SYNC-REV` (`depends_on: [Y-SYNC-STD, C-REV]`).
  - **Wave 4 (5):** `C-WRK` (`depends_on: [C-GRD]`), `Y-GATE-NO-SLEEPS` (`depends_on: [Y-GATE-EFFECT-MISSING, Y-PROD-NO-SLEEPS-CLEANUP]`), `Y-GATE-NO-TEST-IN-SRC` (`depends_on: [Y-GATE-TESTDISC-PIN, Y-PROD-INT-MOVE, Y-PROD-SCHEMA-RENAMES, Y-PROD-TRACE-RENAMES]`), `Y-PROD-STAGES-CLEANUP` (`depends_on: [Y-GATE-DEPLOY-TSTYCHE]`), `Y-SYNC-GRD` (`depends_on: [Y-SYNC-REV, C-GRD]`).
  - **Wave 5 (2):** `Y-GATE-NO-SUPPRESSION` (`depends_on: [Y-GATE-TESTDISC-PIN, Y-PROD-STAGES-CLEANUP, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3, Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4, Y-PROD-SUPPRESSIONS-OTHER-1, Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1]`), `Y-SYNC-WRK` (`depends_on: [Y-SYNC-GRD, C-WRK]`).
  - **Wave 6 (1):** `Y-INST-ROOT` (`depends_on: [Y-SYNC-STD, Y-SYNC-WRK, Y-GATE-WF-ERRORS]`).

### Dependencies / Assumptions

- **Base commit and fetch state:** All measurements and file lists were verified against `origin/main` = `66df695990ade021a89de4013d589401b852f071` of `systemfsoftware/younna-ai` (post-#11867). Implementers start each work branch with `wt -C <repo> switch --create <branch> --base origin/main --no-cd` after `git fetch origin` (never `git worktree add`), from their repo's own clone, or for scratch probes at a ref with `wt -C <repo> switch --create scratch/<name> --base <ref> --path "$KIROCREW_SCRATCH/<name>" --no-cd --no-hooks`.
- **External state prerequisites inside `depends_on`:** `depends_on` means the dependency PR has merged to its target base branch (`constitution` `main`, `systemfsoftware` `beta`, `workstation` `main`, or this repo `main`). Three nodes have additional external inputs stated in their R-IDs and catalog entries: `Y-GATE-TESTDISC-PIN` additionally requires the changesets release PR merged on `beta` and npm version V published and tarball-verified; `Y-PACK-PIN` requires a concrete 40-char commit on `origin/beta` containing all six merged pack PRs; each `Y-SYNC-*` pulls the concrete upstream merge commit SHA on `constitution` `main` rather than an unmerged branch tip.
- **Parallel work and stacking without violating dependencies:** Units with disjoint files and empty `depends_on` build concurrently from Wave 1. Where a team chooses to build a dependent branch before its parent merges, push stacked branches (`base` = parent branch, `Depends-On: <parent PR>` in body per owner stack lesson) and never merge ahead of topological order; for `Y-SYNC-*`, `Y-PACK-PIN` and `Y-GATE-TESTDISC-PIN`, do not cut the final pin/pull commit until the real upstream merged commit or published npm version exists so contents and SHA are exact. Do not sit watching a PR in CI or merge queue while other Wave PRs can be built.
- **Repository gates on PRs shipping this contract:** Each implementation PR runs `pr-review-approve` (Gemini review via `mcp__pr_review_start_review` on routine tier, dispositions resolved, `submit_verdict` approval as `kiro-systemf[bot]` when clean) and merges through Mergify; owner review or merge approval is never requested. Never use `PRE_PUSH_BREAK_GLASS` or push to protected `main` directly. Grader changes (preset rule enablements, adding `lint:suppressions` script, removing duplicate `locked-surfaces` from `scripts/check`, fixing `scripts/affected-integration`, upstream constitution and pack rule edits) all land in their own `grader-only` PRs holding nothing else per R29/R32, satisfying `SF-GATE-5`.
- **Public repository hygiene before push:** Before pushing any branch to `constitution` or `systemfsoftware` and before every commit on those repos, run `gh repo view <owner>/<repo> --json visibility` and grep the diff and commit messages for private tokens (`younna`, `Younna`, `kiro`, `Kiro`, `Ryan`, `/home/`, `/srv/`, `workstation`, `YOU-`, `SYS-`, private Linear IDs or local run IDs) and verify zero matches. `workstation` is private, so cross-repo `workstation` work still avoids referencing other private repos in files by default.
- **Local resource and filesystem rules:** Test/typecheck probes put temp DBs and scratch outputs in `/dev/shm` (`TMPDIR=/dev/shm/<name>` before entering any dev shell) and delete them after. Never run full test suites or e2e locally on this shared host — use package-targeted tests locally and CI `static`/queue runs for heavy clean-tree lint sweeps (`SF-GATE-5` explicitly permits a CI run when too heavy to run locally).
- **Bend law freeze unchanged:** No PR in this contract edits `LAWS.bend`, `PROOF.bend`, `FREEZE.json`, or any law meaning; `Y-GATE-BEND-TEST` only moves existing shell commands from `build` to `test` scripts in `package.json`, so Gemini law-drafting and re-freezing rules are not triggered.

### Sources / Research

- Constitution and law: `repos/constitution/CODING_STANDARDS.md` (`SF-IMP-1`, `SF-IMP-3`, `SF-IMP-4`, `SF-IMP-5`, `SF-TST-1`, `SF-TST-5`, `SF-TST-6`, `SF-TST-7`, `SF-GATE-5`), `repos/constitution/GRADERS.md` (`SF-GATE-1`–`SF-GATE-6`), `repos/constitution/REVIEW.md` (lines 4–5, 15–19, 74), `repos/constitution/WORKING.md` (`SF-WRK-8`, lines 42–43).
- Prior settled owner rulings and plans: `docs/plans/2026-12-28-1019-refactor-no-prose-plan.md` (R1–R16: R4 mistake threshold, R5 refusal + fix message, R9 prose replays, R12 `AGENTS.md` locked-surfaces and `CLAUDE.md` constitution import, R13–R16 settings lock), `docs/plans/2026-12-29-1804-refactor-real-gherkin-integration-tests-plan.md` (user-directed BDD Gherkin integration tests at boundaries, integration tests out of `src/`).
- Local gates and lock files read on `origin/main`: `AGENTS.md` (4,316 bytes), `CLAUDE.md`, `.mergify.yml` (lines 34–235, five queues), `.github/workflows/static.yml`, `.github/workflows/settings-lock.yml`, `scripts/settings-lock` (`releaseAgeEntries` and `releaseAgeKeys`), `scripts/settings-lock-status` (`judge()`), `scripts/settled-settings.json`, `scripts/check` (lines 318–326, 663–674, 730), `scripts/affected-integration` (lines 4–38), `scripts/agents-length`, `scripts/locked-surfaces.test` (mode `100755`), `gritlint-rules/root-tasks-closed-list.md` (`root-turbo-task-unknown`), `turbo.json` (`build`, `codegen`, `test`, `lint`, `//#lint`, `//#test`), `package.json` (`lint` and existing `lint:*` scripts), `.compound-engineering/config.yaml` (no `docs_root` key -> root `docs`; 1 remote beta pack + 4 local packs), `subtrees.toml` (`constitution` entry).
- Local oxlint rules and presets read from source: `packages/toolchain/oxlint-preset/src/index.ts` (`plainUnitTestsAllowed` line 198, `testsOfPackageInternals` lines 169–193, `presetPartsOf` line 244), `packages/toolchain/oxlint-preset/src/whole-tree.ts` (`tsgoRulesOff` lines 28–39, `properties-only-for-workflows` override block, `**/*` rules map around line 114 with `platform-worker-declared-by-stead` at `'error'`), `packages/toolchain/oxlint-plugin/src/properties-only-for-workflows.ts`, `packages/toolchain/oxlint-plugin/src/no-sleeps.ts`, `packages/toolchain/oxlint-plugin/src/unit-test-no-io.ts`, `packages/toolchain/oxlint-plugin/src/platform-worker-declared-by-stead.ts` with `packages/server/worker-iac/src/stead-worker.ts:86`, `packages/toolchain/oxlint-plugin/src/worker-declared-by-alchemy.ts`, `node_modules/@systemfsoftware/tsconfig/effect.json` (`ignoreEffectErrorsInTscExitCode: true`).
- Test and pack paths verified on `origin/main`: `packages/client/public-site-edge/test-types/tsconfig.json` and `tsconfig.test.json` and `package.json` (tstyche layout reference), `packages/server/deploy-table/src/stages.ts` (lines 449–454) and `src/stage.ts` (`FaultModesOf` line 10, `deploysInOrder`), `packages/toolchain/vitest-package-config/vitest-package-config.ts` (`tests/**/*.integration.test.ts` glob), `stacks/billing/package.json` and `stacks/type-checker/package.json` (`unit: "application"`), `userland/saved-app-template/pnpm-workspace.yaml` and `package.json` and `starter/package.json` and `starter/AGENTS.md`, `packages/server/worker-iac/src/stead-worker.ts`, `packages/server/desk-evidence/src/judge-record.ts` (`versionMarkOf`), `stacks/apps/src/desk-v1/desk-v1-service.ts`, `stacks/apps/tests/apps-record-worker.integration.test.ts` (imports `desk-record-tools-worker-ops`), `stacks/platform/scripts/` (11 scripts present), `.claude/skills/desk-evals/SKILL.md` (lines 49–50), `userland/kit/AGENTS.md` and `CODING_STANDARDS.md` and `userland/app-sdk/AGENTS.md` and `CODING_STANDARDS.md` (all four exist).
- Enrolled local pack citations (governed by synced `REVIEW.md` and `SF-GATE-5` rubric isolation): `(pack: tests, README.md)`, `(pack: tests, a-property-earns-its-place.md)`, `(pack: tests, the-export-line-picks-the-home-of-a-unit-test.md)`, `(pack: tests, a-parser-or-helper-is-tested-by-a-table-of-examples.md)`, `(pack: merge-queue-and-runners, the-merge-queue-draft-is-the-only-gate.md)`, `(pack: deploy-stacks, a-stage-deploys-in-one-job.md)`. Upstream beta packs read at `systemfsoftware` `beta` and reconciled by R7: `compound-packs/testing/` (`failing-tests-are-fixed-not-weakened.md`, `configuration-gets-no-test-and-no-gate.md`, `tests-use-the-narrowest-honest-seam.md`), `compound-packs/property-testing/` (3 example files + `properties-state-what-the-contract-claims.md`), `compound-packs/check-hygiene/` (`a-lint-rule-enforces-a-decision-it-never-makes-one.md`, `ci-never-grades-the-repository-itself.md`), `compound-packs/schema-modelling/`.
- External repository checks and empirical probes run in this session: `gh repo view systemfsoftware/constitution --json visibility` = `PUBLIC`, `systemfsoftware/systemfsoftware` = `PUBLIC`, `systemfsoftware/workstation` = `PRIVATE`; `npm pack @systemfsoftware/oxlint-plugin-test-discipline@11.0.0-beta.11` tarball inspection (dangling `./src/no-inline-suppression.ts` bin vs shipped `dist/no-inline-suppression.mjs` with shebang); upstream `beta` `no-test-file-in-src.ts` and `lane.ts` source (`lanesOf` harness value-import packages and `isPlainUnitTestBasename`); `scanSuppressions` run across all tracked files outside `repos/` and `vendor/` yielding 47 findings in 35 files; config-override oxlint runs measuring `unstable-api-usage` at 472 errors/108 files vs 0 measured `missing-effect-context`/`missing-effect-error` in 4 large Effect packages and upstream recommended severities; unpackaged `bend-laws-tools verify --no-draft` passing 16/16 Bend cores (rc 0) vs packaged wrapper `-P=laws` Deno permission crash; `bend-laws` skill rule that `bend PROOF.bend --verdict` runs as its own cached test task that gates the merge and never inside the artifact build; workstation `pkgs/bend-tools/src/bend-laws.ts` (~line 1241) `draft = result.status` exit-0 defect on `changed`.
- Gemini rulings on thread `https://gemini.google.com/app/6fae4691959eb881`: Round 1 design ruling, Round 2 design ruling (20-PR draft superseded in part by measured corrections here), Round 3 ask `20261230T194419Z-855e4f77` (`Helium` kind `design`, `R1`–`R12` rulings, `FINAL C1 TO C30`, `CONTRADICTION SWEEP` all PASS and `ALL CONTRADICTIONS RESOLVED: YES`; final PR set here is 47 after activating `Y-GATE-BEND-TEST`, setting exact wave assignments by DAG longest-path, and removing cross-tags so non-build C items reference zero local PRs). Note for downstream planning: Round 3 had `kind: design`, not a separate `requirements` kind ask, because this contract is a cross-repo policy/gate redesign whose requirements and PR scope were settled together on the thread's Gemini design rulings.

### Final C1–C30 Dispositions

Every C item has exactly one disposition. `build` rows list their exact build PR ids; `leave-alone` and `denied-closed` rows name zero local PRs (C7 notes the upstream pack alignment `B-TST-DEL` carried separately under R7).

| C item | Disposition   | PR ids                                                                                                                                                                                                                                                                                                                                                          | Governing R / reason                                                                                     |
| ------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| C1     | build         | `C-REV`, `C-STD`, `Y-PACK-TESTS`, `Y-SYNC-REV`, `Y-SYNC-STD`                                                                                                                                                                                                                                                                                                    | R1, R3, R9                                                                                               |
| C2     | build         | `B-PROP-EX`, `C-STD`, `Y-GATE-WF-ERRORS`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4`, `Y-PROD-SUPPRESSIONS-OTHER-1`, `Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1`, `Y-PROD-WF-GETORTHROW`, `Y-SYNC-STD`                                               | R2, R7, R13, R16 (PR-id cell locally normalized over ruled C2 scope and catalog)                         |
| C3     | build         | `C-WRK`, `Y-INST-ROOT`, `Y-SYNC-WRK`                                                                                                                                                                                                                                                                                                                            | R5, R27                                                                                                  |
| C4     | build         | `Y-INST-ROOT`, `Y-INST-WRITE-A-TEST`, `Y-PACK-TESTS`                                                                                                                                                                                                                                                                                                            | R9, R27, R28                                                                                             |
| C5     | build         | `B-HYG-LINT`, `C-GRD`, `Y-GATE-NO-TEST-IN-SRC`, `Y-GATE-TESTDISC-PIN`, `Y-GATE-WF-ERRORS`, `Y-PROD-INT-MOVE`, `Y-PROD-SCHEMA-RENAMES`, `Y-PROD-TRACE-RENAMES`, `Y-SYNC-GRD`                                                                                                                                                                                     | R4, R11, R12, R14                                                                                        |
| C6     | build         | `C-STD`, `Y-GATE-NO-TEST-IN-SRC`, `Y-PROD-INT-MOVE`, `Y-PROD-SCHEMA-RENAMES`, `Y-SYNC-STD`                                                                                                                                                                                                                                                                      | R1, R10, R11, R12                                                                                        |
| C7     | leave-alone   | none (`B-TST-DEL` aligns beta prose upstream under R7)                                                                                                                                                                                                                                                                                                          | Local `SF-TST-5`/`SF-TST-7` already cover triage; Scope Boundaries.                                      |
| C8     | build         | `B-PROP-RT`, `Y-PACK-TESTS`                                                                                                                                                                                                                                                                                                                                     | R7, R9                                                                                                   |
| C9     | build         | `C-REV`, `C-STD`, `Y-GATE-NO-TEST-IN-SRC`, `Y-PROD-INT-MOVE`, `Y-PROD-SCHEMA-RENAMES`, `Y-PROD-TRACE-RENAMES`, `Y-SYNC-REV`, `Y-SYNC-STD`                                                                                                                                                                                                                       | R1, R3, R10, R11, R12                                                                                    |
| C10    | build         | `B-TST-CFG`                                                                                                                                                                                                                                                                                                                                                     | R7                                                                                                       |
| C11    | leave-alone   | none                                                                                                                                                                                                                                                                                                                                                            | Boundary BDD tests already lawful under `SF-IMP-5` (R12, Scope Boundaries).                              |
| C12    | build         | `Y-GATE-AFFECTED`, `Y-PACK-MERGEQ`                                                                                                                                                                                                                                                                                                                              | R23                                                                                                      |
| C13    | build         | `B-HYG-CI`, `B-TST-CFG`, `Y-GATE-CHECK-LOCK`                                                                                                                                                                                                                                                                                                                    | R7, R24 (`QUEUE_SPEED` cap conflict refuted: `max_parallel_checks: 2`, `max_checks_retries: 0`).         |
| C14    | leave-alone   | none                                                                                                                                                                                                                                                                                                                                                            | Distinct root `lint:*` rule sets are not duplicates (Scope Boundaries).                                  |
| C15    | build         | `B-HYG-LINT`, `C-GRD`, `Y-SYNC-GRD`                                                                                                                                                                                                                                                                                                                             | R4, R7                                                                                                   |
| C16    | build         | `C-REV`, `Y-GATE-DEPLOY-TSTYCHE`, `Y-PROD-STAGES-CLEANUP`, `Y-SYNC-REV`                                                                                                                                                                                                                                                                                         | R3, R17                                                                                                  |
| C17    | build         | `Y-GATE-EFFECT-MISSING`                                                                                                                                                                                                                                                                                                                                         | R19 (supersedes Round 2 three-rule parity).                                                              |
| C18    | build         | `B-NIS`, `Y-GATE-NO-SUPPRESSION`, `Y-GATE-NO-TEST-IN-SRC`, `Y-GATE-TESTDISC-PIN`, `Y-PROD-INT-MOVE`, `Y-PROD-STAGES-CLEANUP`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3`, `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4`, `Y-PROD-SUPPRESSIONS-OTHER-1`, `Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1` | R14–R18                                                                                                  |
| C19    | build         | `Y-GATE-NO-SLEEPS`, `Y-PROD-NO-SLEEPS-CLEANUP`                                                                                                                                                                                                                                                                                                                  | R20 (`platform-worker-declared-by-stead` refuted and left alone; Scope Boundaries).                      |
| C20    | build         | `Y-GATE-BEND-TEST`                                                                                                                                                                                                                                                                                                                                              | R21                                                                                                      |
| C21    | build         | `W-BEND-VERIFY` (CI `verify --no-draft` dropped)                                                                                                                                                                                                                                                                                                                | R22                                                                                                      |
| C22    | leave-alone   | none                                                                                                                                                                                                                                                                                                                                                            | `bend-laws` skill owns placement rule; not duplicated in `AGENTS.md` (Scope Boundaries).                 |
| C23    | build         | `Y-CS-APP-SDK-LINK`, `Y-DOC-TRUTH`, `Y-INST-ROOT`, `Y-PACK-DEPLOY-LINKS`, `Y-SKILL-DESKEVAL-LINK`                                                                                                                                                                                                                                                               | R25, R26, R27                                                                                            |
| C24    | build         | `Y-DOC-TRUTH`                                                                                                                                                                                                                                                                                                                                                   | R26                                                                                                      |
| C25    | leave-alone   | none (`Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1` cleans its 3 casts under R16)                                                                                                                                                                                                                                                                                      | Starter workspace/CI left alone; only double casts cleaned (Scope Boundaries).                           |
| C26    | leave-alone   | none                                                                                                                                                                                                                                                                                                                                                            | `scripts/check` structure untouched outside R24's 4-line removal (Scope Boundaries).                     |
| C27    | denied-closed | none                                                                                                                                                                                                                                                                                                                                                            | Locked `scripts/locked-surfaces` and its test never edited; R24 touches only non-locked `scripts/check`. |
| C28    | build         | `Y-INST-ROOT`                                                                                                                                                                                                                                                                                                                                                   | R27                                                                                                      |
| C29    | build         | `B-HYG-CI`, `Y-PACK-PIN`                                                                                                                                                                                                                                                                                                                                        | R7, R8                                                                                                   |
| C30    | build         | `B-HYG-LINT`                                                                                                                                                                                                                                                                                                                                                    | R7                                                                                                       |

---

## Planning Contract

Product Contract preservation: Product Contract meaning and all stable `R1`–`R32`, flow, and acceptance IDs are unchanged. Meaning-preserving clarifications inside Product Contract: Goal Capsule execution-profile and open-blocker lines, `session-settled` Key Decisions recording the owner's settled choices with provenance citations on the `Workflow.make` decision, `### Cross-Repository Wave-1 Pass` (active in this run per the settled cross-repo Key Decision and Packaging bet 3) separated from `### Deferred to Follow-Up Work` (holding only merge/npm-gated Waves 2–6). `PR1`–`PR17` regrouping in `## Implementation Units` restores R16's explicit six file-partitioned suppression PRs and matches the PR catalog 1:1; it changes no `R1`–`R32` text.

### Key Technical Decisions

- KTD1. Active local work ships as seventeen parallel PR branches cut from current `origin/main` (`PR1`–`PR17`, one branch per unit `U1`–`U17`, each corresponding to one local Wave-1 catalog PR id), never as one mixed PR and never via `gh stack`. Each PR branch carries only its own unit's whole-file changes. Because all 17 file sets are pairwise disjoint and every grader-only group (`PR1`–`PR5`) touches only its own grader files, each PR diff against `main` satisfies `SF-GATE-5` individually and enters `.mergify.yml`'s `default` queue on `kiro-systemf[bot]` approval plus green `settings-lock`, `static`, `integration`, and `checks / check`, without `queue/stack` labels or `@mergifyio queue` App-write commands. `PR10`–`PR15` are R16's six file-partitioned `Y-PROD-SUPPRESSIONS-*` PRs (zero shared file between any two). The plan document itself is committed in `PR7` (non-grader `Y-PROD-INT-MOVE`, alongside code moves) so `scripts/check` lines 318–321 never see a plan-only diff and no grader-only PR carries `docs/plans/`.
- KTD2. Cross-repo fixes build and ship from their own repository checkouts, never by editing `repos/constitution/` or any subtree mirror inside `younna-ai` (session-settled: user-directed — chosen over local-only scope or in-place subtree mirror edits: the owner explicitly directed cross-repo fixes and subtree mirrors are updated by sync PRs after upstream merges). This instantiates the labeled Key Decision governing `R4, R14, R29, R30` and applies `R29`/`R30` per target repo.
- KTD3. The cross-repo Wave-1 PRs run in nine separate worktrees with `git fetch origin` done first, using `wt -C <clone> switch --create <branch> --base <remote>/<base> --no-cd` (never `git worktree add`, never touching another checkout's dirty WIP). `C-STD` uses a fresh clone of public `systemfsoftware/constitution` into the coding root `/srv/projects/constitution` (no local clone existed at planning time) then a `wt` branch off `origin/main`. The seven `B-*` PRs each get a `wt` branch off `origin/beta` from `/srv/projects/systemfsoftware`. `W-BEND-VERIFY` gets a `wt` branch off `origin/main` from `/srv/projects/workstation`, leaving `/srv/projects/workstation`'s modified `.compound-engineering/config.yaml` and untracked files untouched. Upstream branches merge order on `constitution` `main` stays `C-STD` -> `C-REV` -> `C-GRD` -> `C-WRK` per R6.
- KTD4. Implementation runs natively inline in this session with no coding subagent dispatches and no nested `claude` or `omp` CLI processes, per Crew standing law (`guard-no-implement-spawn`) and owner learned corrections. `ce-work` Return-to-Caller Mode governs `ce-work`'s tail (implementation, per-unit verification, canonical path-limited commits on one integration branch, then structured return with `standalone_shipping_skipped: true`), and `lfg` owns splitting into the seventeen `PR1`–`PR17` branches per KTD1 (seventeen sibling worktrees from `origin/main`, never stacked on each other). User merging authority was not granted, so neither `lfg` nor `ce-babysit-pr` merges PRs by hand. Approval uses `pr_review` (`start_review` + Helium `review` read where required by `start_review` + `submit_verdict` as `kiro-systemf[bot]`) following `pr-review-approve` (which is also where the review budget's `Hydrogen` lane runs — never send a plan to browser Gemini per `GEM-3`). Explicit run stop line: once `PR1`–`PR17` and the 9 cross-repo Wave-1 PRs are open, approved (or carrying an exact recorded external/GitHub-refusal blocker), and have CI driven to a decided state, this run stops and reports Waves 2–6 as deferred follow-up work.
- KTD5. In `Y-PROD-INT-MOVE` (`U7`), relative imports from moved files are rewritten by target module identity, not blind `../` arithmetic. In `stacks/billing`, every import pointing into `src/` (including fixtures) becomes `#billing/<path relative to src/>`, matching existing `stacks/billing/tests/` imports of `#billing/__tests__/__fixtures__/billing-cluster.js` under package.json `"imports": {"#billing/*": "./src/*"}` and never reaching `../src/`. In `stacks/type-checker` (`imports` field absent, `package.json` forbidden to edit in `PR7`), `../checker.js` becomes `../src/checker.js`, which preset `no-restricted-imports` (`appImportPatterns` only bans `@younna/platform`, `@younna/public-site`, `@younna/indexer` package imports) permits. Both stacks' `tsconfig.test.json` already `include` `"tests"` and `vitest-package-config` already globs `tests/**/*.integration.test.ts`, so zero `tsconfig` or `vitest` edits are needed or allowed.
- KTD6. `Y-GATE-BEND-TEST` (`U3`) is safe to leave `turbo.json` untouched because `turbo.json` `test.inputs` is `["$TURBO_DEFAULT$", "!**/*.md"]`, which hashes tracked `LAWS.bend`, `PROOF.bend`, and `FREEZE.json`. Proof caching therefore invalidates on law or proof edits while `LAWS.bend` freeze hashes stay unchanged. Local Bend checks run with the repo flake's `bend` binary on `PATH` (flake input `bend` rev `5838603c692e02cd8c368b988394e34bf328cb0e` from `nix/flake.nix` line 25) and never download a toolchain.

### High-Level Technical Design

```mermaid
flowchart TB
  subgraph local ["This repository (younna-ai)"]
    M["origin/main"] --> G1["PR1: affected-integration (grader-only)"]
    M --> G2["PR2: scripts/check dedup (grader-only)"]
    M --> G3["PR3: 13 core package.json proofs in test (grader-only)"]
    M --> G4["PR4: deploy-stacks pack links (grader-only)"]
    M --> G5["PR5: merge-queue pack line (grader-only)"]
    M --> G6["PR6: app-sdk CODING_STANDARDS link (single file)"]
    M --> GN["PR7-PR17: non-grader units U7-U17 one PR each (PR10-PR15 = R16 six suppression PRs; plan doc in PR7)"]
    G1 --> RV["pr_review gate + Gemini review + submit_verdict as kiro-systemf[bot]"]
    G2 --> RV
    G3 --> RV
    G4 --> RV
    G5 --> RV
    G6 --> RV
    GN --> RV
    RV --> MQ["Mergify default queue on CI + settings-lock + checks / check (no manual merge by agent)"]
  end

  subgraph xrepo ["Cross-repo Wave-1 checkouts (separate worktrees)"]
    CS["constitution origin/main -> C-STD PR"] --> CM["C-STD merges to constitution main"]
    SS["systemfsoftware origin/beta -> 7 B-* PRs"] --> SN["B-NIS merges + release PR merges + npm V published"]
    WS["workstation origin/main -> W-BEND-VERIFY PR"]
  end

  CM --> W2["Wave 2 start waits cleared -> ce-plan/ce-work follow-up runs"]
  SN --> W2
  MQ --> W2
  W2 --> W36["Waves 3-6 per catalog depends_on (clean-tree proof before each grader enablement)"]
```

### Assumptions

These are un-validated agent bets recorded by the headless synthesis path, not owner-confirmed decisions. Each governs execution packaging for this run and can be corrected by the user without changing the Product Contract's WHAT.

- **Packaging bet 1 (active unit set):** Running `ce-plan` inside `$lfg` scopes `## Implementation Units` (`U1`–`U17` / `PR1`–`PR17`) to Wave-1 PRs in this checkout (`depends_on` empty in this repo). The 9 cross-repo Wave-1 PRs are also active in this run and execute in the cross-repo pass (`### Cross-Repository Wave-1 Pass`, KTD3, Packaging bet 3) outside `ce-work`'s single-repo chain. Only merge/npm-gated Waves 2–6 sit under `### Deferred to Follow-Up Work` (per `structure.md` 3.3), rather than forcing `ce-work` to build Wave 2+ edits on one branch before their prerequisite PRs merge. Alternative rejected: building Wave 2+ on one branch against unmerged assumptions, which would break clean-tree proofs and `SF-GATE-5`.
- **Packaging bet 2 (non-grader one-to-one packaging in `PR7`–`PR17`):** Each non-grader unit `U7`–`U17` ships as its own catalog-matching PR (`PR7` = `Y-PROD-INT-MOVE`, `PR8` = `Y-PROD-SCHEMA-RENAMES`, `PR9` = `Y-PROD-WF-GETORTHROW`, `PR10`–`PR15` = the six `Y-PROD-SUPPRESSIONS-*` PRs, `PR16` = `Y-PROD-NO-SLEEPS-CLEANUP`, `PR17` = `Y-DOC-TRUTH`). Product Contract `R16` explicitly requires six separate file-partitioned `Y-PROD-SUPPRESSIONS-*` PRs with zero shared file; splitting every unit 1:1 satisfies `R16`, matches the verified PR catalog counts, and keeps rollback separable (a revert of sleep rewrites or doc links never reverts integration moves or suppression partitions). `PR7` carries the plan document alongside its code moves. `Y-CS-APP-SDK-LINK` stays in single-file group `PR6` because its filename `CODING_STANDARDS.md` is named in `SF-GATE-5`'s grader list while Gemini Round 3 R1 ruled its pure path correction `non-grader`, keeping `PR6` pure under either reading.
- **Packaging bet 3 (cross-repo execution inside one session):** The nine cross-repo Wave-1 PRs are built, verified, pushed, and opened inline by this session in their separate `wt` worktrees (outside `ce-work`'s single-repo Return-to-Caller commit chain) with each PR reviewed and approved through its repo's `pr_review` gate. Merging on `constitution` `main` or `systemfsoftware` `beta` follows each repo's queue rules and review approvals, not manual agent merges.

---

## Implementation Units

Each `PR<N>` group below implements exactly `U<N>` (1:1 for `N` = 1..17), matching one local Wave-1 PR id in `### Cross-Repository PR Catalog`, and names its `Waits on:` edges and the reason it ships as its own PR. Active groups `PR1`–`PR17` are parallel branches from current `origin/main`, not a git stack, so `Waits on: none` means no merge or start wait and merge-order-only independence (`depends_on: []`). `R29`–`R31` global guardrails apply to every group and are stated in `### Cross-Repository PR Catalog` and `## Definition of Done`.

Unit Index (navigation aid only; unit bodies govern):

| U-ID | Title                                                       | Primary files touched                            | Depends on (U-IDs) |
| ---- | ----------------------------------------------------------- | ------------------------------------------------ | ------------------ |
| U1   | Fail closed on `affected-integration` listing errors        | `scripts/affected-integration`                   | none               |
| U2   | Remove duplicate `locked-surfaces` run from `scripts/check` | `scripts/check`                                  | none               |
| U3   | Run Bend proofs in cached `test` not `build` in 13 cores    | 13 core `package.json` files                     | none               |
| U4   | Point deploy-stacks pack at live deploy table               | 4 `deploy-stacks` pack files                     | none               |
| U5   | Remove contradictory merge-queue sentence clause            | `the-merge-queue-draft-is-the-only-gate.md`      | none               |
| U6   | Fix stale `pinned-set.ts` link in app-sdk standards         | `userland/app-sdk/CODING_STANDARDS.md`           | none               |
| U7   | Move 9 integration tests from `src/` to `tests/`            | 9 billing/type-checker test moves                | none               |
| U8   | Rename 8 schema/runner-named unit test files                | 8 test renames under `src/__tests__/`            | none               |
| U9   | Remove all `getOrThrow` from 4 `Workflow.make` modules      | 4 `*.workflow.ts` decision files                 | none               |
| U10  | Clean suppressions bucket 1 (contracts/db/edge)             | 8 `src/` files                                   | none               |
| U11  | Clean suppressions bucket 2 (edge/markets/session/apps)     | 8 `src/` files                                   | none               |
| U12  | Clean suppressions bucket 3 (stores/connections/markets)    | 8 `src/` files                                   | none               |
| U13  | Clean suppressions bucket 4 (markets/otp/story stand-in)    | 4 `src/` files                                   | none               |
| U14  | Clean operator-view pipeable disable                        | `operator-view-store.ts`                         | none               |
| U15  | Clean double casts (`as unknown as`) bucket                 | 8 source files incl. 2 starter files             | none               |
| U16  | Replace 13 `Effect.sleep` calls in 6 test files             | 6 test files                                     | none               |
| U17  | Repair explainer links and deduplicate glossary headings    | `docs/explainers/what-desk-is.md`, `CONCEPTS.md` | none               |

### PR1: `Y-GATE-AFFECTED` fail closed on affected-integration listing errors

- **Reason for separate PR:** `SF-GATE-5` (owner-settled grader isolation, Key Decision governing `R14, R29, R30`) requires editing grader `scripts/affected-integration` only in a PR whose task is that grader, holding nothing else.
- **Waits on:** none (parallel PR cut from `origin/main`; no merge or start dependency on `PR2`–`PR17`, disjoint files). Deployment that must be live before merge: none.

### U1. Fail closed on `affected-integration` listing errors

- **Goal:** Make `scripts/affected-integration list` exit non-zero instead of silently dropping a suite when test listing or count parsing fails, so a failed listing never looks like an empty affected set that skips `integration` and enters the merge queue.
- **Requirements:** R23, R29, R30 (plus labeled Key Decision on cross-repo/grader/locked-surface isolation via `R29, R30`).
- **Dependencies:** none.
- **Files:**
  - `scripts/affected-integration`
- **Approach:**
  1. In the `list)` branch (lines 30–38 on `b029fe97ce`), replace the `vitest list` failure handler's `continue` with `exit 1` and update its stderr message to `affected-integration: could not list $suite's tests; refusing to report an empty integration set`.
  2. Replace the `jq -er length` failure handler's `continue` with `exit 1` and update its stderr message to `affected-integration: could not read $suite's list; refusing to report an empty integration set`.
  3. Keep the preceding `pnpm turbo run codegen ... || exit $?` guard, `whole_paths() || exit 2` handling, `run` branch, and all comments outside the two changed message strings byte-identical.
- **Patterns to follow:** existing `whole_paths` (`|| return` propagated to `|| exit 2` on line 40) and the existing `*) exit 2 ;;` refusal branch in the same script.
- **Test scenarios:**
  - Clean tree with working `vitest list` and `jq`: `bash scripts/affected-integration list` exits 0 and prints only suites with `count > 0` (no false refusal).
  - Refusal case A (scratch `/dev/shm` copy with a PATH shim or stubbed `vitest` for one suite exiting 1): script exits 1 and writes the `refusing to report an empty integration set` message on stderr instead of continuing with partial output.
  - Refusal case B (scratch shim making `vitest list` print invalid JSON so `jq -er length` fails): script exits 1 on stderr message instead of printing `0`.
- **Verification:** `bash -n scripts/affected-integration` passes. `git diff origin/main --name-only` lists only `scripts/affected-integration`. Scratch refusal proofs above pass in `/dev/shm` with cleanup. CI `static` (and `integration` if triggered) passes.

### PR2: `Y-GATE-CHECK-LOCK` remove duplicate locked-surfaces call from `scripts/check`

- **Reason for separate PR:** `SF-GATE-5` grader-only isolation for editing grader `scripts/check` (separate grader task from `scripts/affected-integration` in `PR1`).
- **Waits on:** none (parallel PR cut from `origin/main`, disjoint file from all other active groups). Deployment that must be live before merge: none.

### U2. Remove duplicate `locked-surfaces` run from `scripts/check`

- **Goal:** Delete the duplicate `locked-surfaces` invocation inside `scripts/check` because `settings-lock` status already runs `main`'s `scripts/locked-surfaces` on every PR and is required by every Mergify queue's `queue_conditions`.
- **Requirements:** R24, R29, R30, R31, R32.
- **Dependencies:** none.
- **Files:**
  - `scripts/check`
- **Approach:**
  1. Delete lines 322–325 on `origin/main`: the exact 4-line block starting `if git cat-file -e "$base:scripts/locked-surfaces" 2>/dev/null; then` through its closing `fi` before `lap merge`.
  2. Leave line 321 `fi` directly adjacent to `lap merge "$(printf '%s\n' "$files" | wc -l) files"` and change no other line of `scripts/check`.
  3. Do not touch `scripts/locked-surfaces`, `scripts/locked-surfaces.test`, `scripts/settings-lock`, `scripts/settled-settings.json`, or `.mergify.yml` (all locked or `settled-settings` protected).
- **Patterns to follow:** `scripts/settings-lock-status` `judge()` (runs `scripts/locked-surfaces "$main" "$merged"` from `main` via `.github/workflows/settings-lock.yml` `workflow_run`) and `.mergify.yml` `default` `queue_conditions` (`check-success = settings-lock` alternative).
- **Test scenarios:**
  - Clean tree syntax and self-test: `bash -n scripts/check` exits 0 and `bash scripts/locked-surfaces.test` (with `TMPDIR` under `/dev/shm`) passes unchanged.
  - Clean-tree lock gate proof: `git diff origin/main -- scripts/locked-surfaces scripts/locked-surfaces.test scripts/settings-lock scripts/settled-settings.json .mergify.yml` is byte-empty and CI `settings-lock` status succeeds on the PR head.
  - Refusal still enforced externally: confirm in `scripts/settings-lock` (`locked-surfaces` call) that main's checker still refuses a planted change to `scripts/locked-surfaces` in a `/dev/shm` scratch copy (no PR edit to any locked file).
- **Verification:** `bash -n scripts/check` exit 0, `bash scripts/locked-surfaces.test` exit 0, diff path assertion shows only `scripts/check`, and CI `static` plus `settings-lock` green on the PR.

### PR3: `Y-GATE-BEND-TEST` move Bend proof verdicts from build to cached test

- **Reason for separate PR:** `SF-GATE-5` grader-only isolation for changing package build/test gate scripts across the 13 Bend cores (no runtime source files or non-grader edits allowed in the PR).
- **Waits on:** none (parallel PR cut from `origin/main`, disjoint `package.json` files from all other active groups). Deployment that must be live before merge: none.

### U3. Move Bend proof verdicts from build to cached test in 13 core packages

- **Goal:** Make each of the 13 Bend core packages compile `Core.mjs` in `build` and run the frozen `LAWS.bend` sha256 check plus `bend PROOF.bend --verdict` in its cached `test` script, matching the `bend-laws` placement rule.
- **Requirements:** R21, R29, R30.
- **Dependencies:** none.
- **Files:**
  - `packages/server/address-rotation-core/package.json`
  - `packages/server/archive-block-core/package.json`
  - `packages/server/desk-grading-core/package.json`
  - `packages/server/free-edits-core/package.json`
  - `packages/server/free-trial-core/package.json`
  - `packages/server/home-core/package.json`
  - `packages/server/plan-margin-core/package.json`
  - `packages/server/quote-hearing-core/package.json`
  - `packages/server/reading-versions-core/package.json`
  - `packages/server/telemetry-volume-core/package.json`
  - `packages/server/type-check-queue-core/package.json`
  - `packages/server/week-holds-core/package.json`
  - `packages/toolchain/obfuscator-core/package.json`
- **Approach:**
  1. In each of the 13 files, set `scripts.build` to exactly `mkdir -p dist && bend Core.bend -o dist/Core.mjs` and set `scripts.test` to exactly `grep -qF $(sha256sum LAWS.bend | cut -c1-64) FREEZE.json && bend PROOF.bend --verdict`.
  2. Preserve JSON formatting (2-space indentation, key order, trailing newline) and change no other script or dependency key. Leave `pnpm-lock.yaml` and `turbo.json` unchanged (`turbo.json` `test.inputs` already covers `*.bend` and `FREEZE.json` per KTD6). Do not touch `stacks/billing` `codegen` or `userland/kit/scripts/picture-core.ts` `codegen` (explicitly left alone).
  3. Run local `build` and `test` with the flake's `bend` directory prepended to `PATH` (per KTD6) and `TMPDIR` under `/dev/shm`.
- **Patterns to follow:** existing `build` scripts in these 13 files (which already run `grep -qF $(sha256sum LAWS.bend | cut -c1-64) FREEZE.json && bend PROOF.bend --verdict`) and `turbo.json` `test` task (`dependsOn: ["codegen", "^codegen", "^build", "build"]`).
- **Test scenarios:**
  - Happy path per package: `pnpm --filter <pkg> build` exits 0 and produces `dist/Core.mjs` without invoking proofs, and `pnpm --filter <pkg> test` exits 0 printing `ALL PROOFS CHECK`.
  - Refusal of unpinned law edit: in a `/dev/shm` copy of one core, appending a newline to `LAWS.bend` makes `test` fail at the sha256 `grep` while `build` still succeeds.
  - Refusal of broken proof: in a `/dev/shm` copy of one core, weakening a law so `bend PROOF.bend --verdict` cannot check makes `test` exit non-zero (clean copy `test` already proved pass).
- **Verification:** `git diff --name-only` lists exactly the 13 `package.json` files and `pnpm-lock.yaml` diff is empty. Targeted package `build` and `test` pass for all 13 with flake `bend` on `PATH` and scratch refusal proofs run in `/dev/shm` and cleaned up. CI `static` green.

### PR4: `Y-PACK-DEPLOY-LINKS` replace dead `DEPLOYMENT.md` links in deploy-stacks pack

- **Reason for separate PR:** classified `grader-only` in the verified catalog (pack rubric files governed under `SF-GATE-5` isolation), keeping pack rule edits out of non-grader `PR7`.
- **Waits on:** none (parallel PR cut from `origin/main`, disjoint files). Deployment that must be live before merge: none.

### U4. Point deploy-stacks pack at live deploy table

- **Goal:** Replace all four references to deleted root `DEPLOYMENT.md` in the local `deploy-stacks` pack with live links to `packages/server/deploy-table` without leaving any `DEPLOYMENT.md` string in the pack.
- **Requirements:** R25 (`Y-PACK-DEPLOY-LINKS`).
- **Dependencies:** none.
- **Files:**
  - `.compound-engineering/packs/deploy-stacks/README.md`
  - `.compound-engineering/packs/deploy-stacks/a-stack-reads-only-what-an-earlier-stack-created.md`
  - `.compound-engineering/packs/deploy-stacks/a-stage-deploys-in-one-job.md`
  - `.compound-engineering/packs/deploy-stacks/deploy-jobs-take-credentials-as-inputs.md`
- **Approach:**
  1. In `README.md` (frontmatter-free header paragraph), replace the sentence naming `` `DEPLOYMENT.md` `` with: ``Facts about stack order and each stage's declared credentials live in `packages/server/deploy-table/src/stages.ts` (`needs` graph and `credentials` fields); these rules link there instead of restating them.``
  2. In `a-stack-reads-only-what-an-earlier-stack-created.md`, replace the `[`DEPLOYMENT.md`](../../../DEPLOYMENT.md#order-today)` link with `[`stages.ts`](../../../packages/server/deploy-table/src/stages.ts)` and adjust the sentence to say stack order comes from the `needs` graph in `stages.ts` validated by `deploysInOrder` (`../../../packages/server/deploy-table/src/stage.ts` if linked as a relative link must exist — `stage.ts` verified present).
  3. In `a-stage-deploys-in-one-job.md`, replace `[`DEPLOYMENT.md`](../../../DEPLOYMENT.md)` with `[`stages.ts`](../../../packages/server/deploy-table/src/stages.ts)` keeping the surrounding indexer placement sentence accurate against `stages.ts` (read `stages.ts` entry for the indexer stage before finalizing wording).
  4. In `deploy-jobs-take-credentials-as-inputs.md`, replace `[`DEPLOYMENT.md`](../../../DEPLOYMENT.md#credentials)` with `[`stages.ts`](../../../packages/server/deploy-table/src/stages.ts)` and name each stage's `credentials` list (declared on `Stage` in `stage.ts` line 19, populated in `stages.ts` lines 121 and 338). Touch no rule frontmatter (`title`, `applies_when`, `tags`) and no other rule sentence.
- **Patterns to follow:** existing relative-link convention `../../../` from `.compound-engineering/packs/deploy-stacks/` to repo root and concise declarative pack prose.
- **Test scenarios:**
  - Relative link check: Python `os.path.exists` over every relative `](...)` target in the 4 files resolves 0 missing targets.
  - Zero stale reference: `git grep -n 'DEPLOYMENT.md' -- .compound-engineering/packs/deploy-stacks/` returns no matches (exit 1 from `git grep` = 0 matches).
  - Frontmatter untouched: `git diff` on the 4 files changes no `title:`, `applies_when:`, or `tags:` lines.
- **Verification:** `git diff --name-only` lists only the 4 pack files, the two link/reference checks above pass, and CI `static` is green.

### PR5: `Y-PACK-MERGEQ` fix contradictory "No rule waits for either" clause

- **Reason for separate PR:** classified `grader-only` in the verified catalog (merge-queue pack rubric file), isolated from all non-grader files and from `PR4`'s different pack directory.
- **Waits on:** none (parallel PR cut from `origin/main`, disjoint files). Deployment that must be live before merge: none.

### U5. Remove contradictory merge-queue sentence clause

- **Goal:** Make line 16 of the merge-queue pack describe `static` and `integration` membership in `.mergify.yml` without the self-contradictory standalone clause `No rule waits for either.`.
- **Requirements:** R23, R29, R30.
- **Dependencies:** none.
- **Files:**
  - `.compound-engineering/packs/merge-queue-and-runners/the-merge-queue-draft-is-the-only-gate.md`
- **Approach:**
  1. Replace only the exact substring `No rule waits for either.` on line 16 with `Neither appears in queue_conditions as a check-success or in merge_conditions; queue_conditions only eject a failed or cancelled static or integration run.` (Surrounding sentences already name `static` and `integration` immediately before and after, so `Neither` refers unambiguously to those two checks.)
  2. Touch zero other lines, zero frontmatter, and zero other files. Verify wording against `.mergify.yml` (`default` `queue_conditions` contain only `-check-failure`/`check-cancelled` disjunctions for `static` and `integration`, `merge_conditions` contains only `check-success = checks / check`).
- **Patterns to follow:** line 16's existing concise factual sentences about `.mergify.yml`.
- **Test scenarios:**
  - String removal: `git grep -n 'No rule waits for either' -- .compound-engineering/packs/` exits 1 (0 matches).
  - Fact check: `.mergify.yml` on `origin/main` contains zero `check-success = static` and zero `check-success = integration` under any `queue_conditions` or `merge_conditions` and has `-check-failure`/`check-cancelled` for both in all 5 queue `queue_conditions` (verified by line inspection and a small Python check in `/dev/shm`).
- **Verification:** `git diff --name-only` lists only this one file, `git diff` shows a single-line change, and CI `static` is green.

### PR6: `Y-CS-APP-SDK-LINK` fix stale pinned-set.ts path in app-sdk standards

- **Reason for separate PR:** holds only `userland/app-sdk/CODING_STANDARDS.md`. Per Gemini Round 3 R1 it is a `non-grader` path-link fix, while `SF-GATE-5` names `CODING_STANDARDS.md` generically. Shipping it as a one-file PR prevents mixing any `CODING_STANDARDS.md` filename into non-grader code PRs and satisfies grader-only purity even under the stricter filename reading.
- **Waits on:** none (parallel PR cut from `origin/main`, disjoint file). Deployment that must be live before merge: none.

### U6. Fix stale `pinned-set.ts` link in app-sdk standards

- **Goal:** Point line 7 of `userland/app-sdk/CODING_STANDARDS.md` at the live `pinned-set.ts` location without touching any other line.
- **Requirements:** R25 (`Y-CS-APP-SDK-LINK`, classified non-grader per Gemini Round 3 R1).
- **Dependencies:** none.
- **Files:**
  - `userland/app-sdk/CODING_STANDARDS.md`
- **Approach:**
  1. Replace only the path string `packages/app-release/scripts/pinned-set.ts` with `packages/server/app-release-node/src/pinned-set.ts` on line 7.
  2. Leave the line's `src/server.ts` mention unchanged (`src/server.ts` is an app project's own file, not a repo-root path) and touch no other line or file.
- **Patterns to follow:** existing inline path citation style on line 7.
- **Test scenarios:**
  - Target existence: `test -f packages/server/app-release-node/src/pinned-set.ts` exits 0.
  - Single-line diff: `git diff` shows exactly one line changed in this single file and old path string has 0 matches in the file (`git grep` exit 1).
- **Verification:** `git diff --name-only` lists only `userland/app-sdk/CODING_STANDARDS.md` and CI `static` is green.

### PR7: Non-grader Wave-1 code, test placement, suppression, sleep, and doc cleanups

- **Reason for separate PR:** `PR7` implements catalog item `Y-PROD-INT-MOVE` (`R10`) only, holding zero grader files (`SF-GATE-5` non-grader purity relative to `PR1`–`PR5`) and zero `CODING_STANDARDS.md` files. It also carries this plan file alongside its 18 move paths so no PR is plan-only. Keeping integration moves separate from `PR8`–`PR17` keeps rollback separable and matches the catalog's one-item PR.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups, safe after merge without any deployment). Deployment that must be live before merge: none.

### U7. Move 9 integration tests from `src/` to `tests/`

- **Goal:** Move the eight billing and one type-checker `*.integration.test.ts` files out of `src/__tests__/` into their stack's `tests/` directory with imports rewritten cleanly, editing zero config or manifest files.
- **Requirements:** R10 (catalog item `Y-PROD-INT-MOVE`).
- **Dependencies:** none.
- **Files:**
  - `stacks/billing/src/__tests__/account-pause.integration.test.ts` -> `stacks/billing/tests/account-pause.integration.test.ts`
  - `stacks/billing/src/__tests__/affiliate-approval.integration.test.ts` -> `stacks/billing/tests/affiliate-approval.integration.test.ts`
  - `stacks/billing/src/__tests__/affiliate-commission.integration.test.ts` -> `stacks/billing/tests/affiliate-commission.integration.test.ts`
  - `stacks/billing/src/__tests__/desk-subscription.integration.test.ts` -> `stacks/billing/tests/desk-subscription.integration.test.ts`
  - `stacks/billing/src/__tests__/extra-usage.integration.test.ts` -> `stacks/billing/tests/extra-usage.integration.test.ts`
  - `stacks/billing/src/__tests__/included-usage.integration.test.ts` -> `stacks/billing/tests/included-usage.integration.test.ts`
  - `stacks/billing/src/__tests__/plan-lift.integration.test.ts` -> `stacks/billing/tests/plan-lift.integration.test.ts`
  - `stacks/billing/src/__tests__/stripe-deliveries-never-change-a-plan.integration.test.ts` -> `stacks/billing/tests/stripe-deliveries-never-change-a-plan.integration.test.ts`
  - `stacks/type-checker/src/__tests__/checker.integration.test.ts` -> `stacks/type-checker/tests/checker.integration.test.ts`
- **Approach:**
  1. `git mv` each of the 9 source paths to its target path above (`mkdir -p stacks/type-checker/tests` via `git mv` into the new directory). Verify 0 destinations pre-existed on `origin/main` (`b029fe97ce` checked).
  2. In the 8 moved `stacks/billing` files, rewrite every relative import specifier into package source or fixtures to its `#billing/` package-import equivalent (`../../tables.js` -> `#billing/tables.js`, `../account-pause.js` -> `#billing/account-pause.js`, `./__fixtures__/billing-cluster.js` -> `#billing/__tests__/__fixtures__/billing-cluster.js`, and so on for each relative import). Leave external package imports and non-import strings unchanged (ignore string literals that merely contain paths, which KTD5 avoids by parsing `import`/`export` statements).
  3. In moved `stacks/type-checker/tests/checker.integration.test.ts`, change only `from '../checker.js'` to `from '../src/checker.js'`. Do not touch inline test-source strings in that file (e.g. `FILE('src/page.tsx', ...)`).
  4. Make zero edits to `package.json`, `tsconfig*.json`, `vitest.config.ts`, or `oxlint.config.ts` in either stack (KTD5).
- **Patterns to follow:** sibling `stacks/billing/tests/affiliate-payouts.integration.test.ts` which imports `#billing/account-lifecycle.js` and `#billing/__tests__/__fixtures__/billing-cluster.js`.
- **Test scenarios:**
  - Discovery at new seam: `cd stacks/billing && ../../node_modules/.bin/vitest list --filesOnly --project integration` (or package-local `./node_modules/.bin/vitest`) lists all 8 moved billing files under `tests/` and none under `src/__tests__/`; same `vitest list --filesOnly --project integration` in `stacks/type-checker` lists `tests/checker.integration.test.ts`.
  - Compilation and unit regression: `pnpm --filter @younna/billing-stack typecheck` and `pnpm --filter @younna/type-checker typecheck` exit 0, and unit `vitest run --project test` in both stacks passes (0 missing module errors).
  - Boundary and diff scope: package `lint` on the 9 moved files reports 0 new errors, and `git diff --name-only` shows only the 9 old deleted paths and 9 new added paths (no `package.json` or `tsconfig` or `vitest` changes).
  - Heavy integration execution: real integration suites for these moved files run in CI (`integration` job when selected or merge-queue `test:integration`), recorded in review-brief `gaps` if not run on this shared host.
- **Verification:** typecheck and unit tests pass for both stacks with `TMPDIR` under `/dev/shm`, `vitest list` proves all 9 new paths, and `git diff --name-only` contains only the 18 move paths.

### PR8: `Y-PROD-SCHEMA-RENAMES` rename 8 schema-named unit test files

- **Reason for separate PR:** implements catalog item `Y-PROD-SCHEMA-RENAMES` (`R11`) alone — pure `git mv` renames with byte-identical contents and zero shared files with `PR7` or `PR9`–`PR17`.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U8. Rename 8 schema/runner-named unit test files byte-identically

- **Goal:** Rename eight unit test files under `src/__tests__/` to plain `<stem>.test.ts` basenames with no `schema` or `runner` lane word so `no-test-file-in-src` placement rules treat them as plain unit tests, leaving every file's contents byte-identical.
- **Requirements:** R11 (catalog item `Y-PROD-SCHEMA-RENAMES`).
- **Dependencies:** none.
- **Files:**
  - `packages/contracts/apps/src/home/__tests__/page.schema.test.ts` -> `packages/contracts/apps/src/home/__tests__/page-content.test.ts`
  - `packages/contracts/type-check/src/__tests__/type-check.schema.test.ts` -> `packages/contracts/type-check/src/__tests__/type-check-request.test.ts`
  - `packages/server/agent/src/home/__tests__/advice-words.schema.test.ts` -> `packages/server/agent/src/home/__tests__/advice-words-check.test.ts`
  - `packages/server/agent/src/home/__tests__/check-page.schema.test.ts` -> `packages/server/agent/src/home/__tests__/check-page-rules.test.ts`
  - `packages/server/agent/src/home/__tests__/story-lines.schema.test.ts` -> `packages/server/agent/src/home/__tests__/story-line-faults.test.ts`
  - `stacks/apps/src/home/__tests__/pick-pages.schema.test.ts` -> `stacks/apps/src/home/__tests__/pick-pages-core.test.ts`
  - `tooling/builder-evals/src/home/__tests__/morning.schema.test.ts` -> `tooling/builder-evals/src/home/__tests__/morning-invariants.test.ts`
  - `tooling/builder-evals/src/home/__tests__/runner.test.ts` -> `tooling/builder-evals/src/home/__tests__/summarize-attempts.test.ts`
- **Approach:**
  1. `git mv` each old path to its exact target path above. Change zero bytes inside any file and zero config, `package.json`, or `tsconfig` files.
  2. Confirm each target basename has segment before `.test` (`page-content`, `type-check-request`, `advice-words-check`, `check-page-rules`, `story-line-faults`, `pick-pages-core`, `morning-invariants`, `summarize-attempts`) not in `REFUSED_LANE_WORDS` (`integration`, `conformance`, `differential`, `trace`, `runner`, `e2e`) and none ends in `.schema.test.ts`.
  3. Confirm no other test imports any of the 8 by relative path (`git grep` for the 8 old stems); if an importer exists, update only its import specifier to the new filename and include that path in `Files` with a noted R11 preservation update. (Pre-check on `origin/main` showed tests imported only by vitest glob, verify with `git grep` before commit.)
- **Patterns to follow:** plain `<stem>.test.ts` unit tests under `src/**/__tests__/` per `younna/unit-test-home`.
- **Test scenarios:**
  - Renamed files pass `younna/unit-test-no-io` and `younna/unit-test-home` via `oxlint` with the built plugin (`packages/toolchain/oxlint-plugin/dist/index.mjs`) -> 0 diagnostics (`unit-test-no-io` verified 0 on all 8 pre-rename files at planning time).
  - Targeted unit tests run with `vitest run --project test <new paths>` (with `TMPDIR` under `/dev/shm`) pass for the owning packages (`packages/contracts/apps`, `packages/contracts/type-check`, `packages/server/agent`, `stacks/apps`, `tooling/builder-evals`).
  - `git diff --find-renames=100%` shows 8 pure 100%-similarity renames and 0 content or config diffs.
- **Verification:** 8 `git mv` renames only, unit tests of the renamed files pass, `unit-test-no-io` and `unit-test-home` report 0 on all 8 new paths, and CI `static` green.

### PR9: `Y-PROD-WF-GETORTHROW` remove `getOrThrow` from `Workflow.make` modules

- **Reason for separate PR:** implements catalog item `Y-PROD-WF-GETORTHROW` (`R13`) alone — non-grader production code change separated from test moves/renames and from grader `Y-GATE-WF-ERRORS` (`SF-GATE-5` / `SF-GATE-6`: cleanup lands before lint enablement).
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U9. Remove all `getOrThrow` from 4 `Workflow.make` modules

- **Goal:** Replace all six `getOrThrow` calls across the four `Workflow.make` decision modules with total typed handling while producing identical decisions and fault priority on every input.
- **Requirements:** R13 (catalog item `Y-PROD-WF-GETORTHROW`).
- **Dependencies:** none.
- **Files:**
  - `packages/server/agent/src/render/check-render.workflow.ts`
  - `packages/server/app-space/src/observe-declared-read.workflow.ts`
  - `packages/server/indexer-sources/onchain-token/src/capture-token.workflow.ts`
  - `packages/server/markets-core/src/regime/derive-regime.workflow.ts`
- **Approach:**
  1. `check-render.workflow.ts` `sourceNameOf` (lines 158–164): keep the same `Option.flatMap(Option.fromNullishOr(MarketReadSourceName.fields[id]), (field) => Option.fromNullishOr(field.literal))` expression and replace outer `Option.getOrThrow(...)` with `Option.getOrElse(..., () => id)` (or pipeable `... .pipe(Option.getOrElse(() => id))` matching file's Effect style). `id` comes from `MarketReadSource.literals` so fallback is unreachable without changing `string` return type.
  2. `observe-declared-read.workflow.ts` `readOf` (line 64): replace `Result.getOrThrow(S.encodeResult(S.fromJsonString(S.String))(read.market))` with `JSON.stringify(read.market)` (verified byte-identical for strings on installed `effect`: `S.encodeResult(S.fromJsonString(S.String))(s)` success value equals `JSON.stringify(s)`). Remove `Schema`/`S` import only if `S.` no longer appears anywhere in the file.
  3. `capture-token.workflow.ts` (`answerOf` and `decide`): pass a total `Result.all({ mint: command.mint, holders: command.holders, pools: command.pools })` into `Result.match` inside `Result.succeed(...)` (or pipeable `Result.succeed(...).pipe(...)` keeping `decide` return type `Result.Result<CaptureDecision, Never>`). On `onFailure: failed` return the fault; on `onSuccess: (values)` build `Captured.make({ snapshot: ... })` calling `answerOf(command, values)` where `answerOf` reads `values.mint`, `values.holders`, `values.pools` directly with no `Result.getOrThrow`. `Result.all` fails on the first failing field in key order `mint`, `holders`, `pools` (verified empirically on installed `effect`), identical to old `Option.firstSomeOf([faultOf(command.mint), faultOf(command.holders), faultOf(command.pools)])`. Delete `faultOf` if it becomes unused.
  4. `derive-regime.workflow.ts` (line 51): replace `Option.getOrThrow(S.decodeOption(S.DateTimeUtcFromMillis)(0))` with `DateTime.makeUnsafe(0)` (verified `makeUnsafe` export on installed `effect/DateTime` and `DateTime` namespace already used in file). If `S` or `Option` becomes unused in the file, remove only the unused import binding.
  5. Confirm 0 matches of `getOrThrow`, `orDie` and 0 `ThrowStatement` AST nodes in all 4 files.
- **Patterns to follow:** `capture-token.workflow.ts`'s existing `Result.match`/`Match.value`/`Match.tag(...).pipe(Match.exhaustive)` style and `Result.succeed` wrapping of pure decisions.
- **Test scenarios:**
  - Characterization before and after: run existing property tests `packages/server/indexer-sources/onchain-token/src/__tests__/capture-token.workflow.property.test.ts` and `packages/server/agent/src/render/__tests__/check-render.workflow.property.test.ts` (plus `check-render-reads.workflow.property.test.ts`) with `vitest run --project test` before editing and after editing. All must pass with identical scenario outcomes and zero new tests added.
  - `capture-token` fault ordering scenarios covered by existing property suite: when `mint` fails, `holders` fails, or `pools` fails, `CaptureFailed` carries the first failing fault in `mint` -> `holders` -> `pools` order, and `NotATokenMint` still returns `Captured` with `NotATokenMint` answer when `holders` and `pools` succeeded.
  - Package typechecks and unit suites: `pnpm --filter` `typecheck` and targeted `vitest run --project test` for `packages/server/agent`, `packages/server/app-space`, `packages/server/indexer-sources/onchain-token`, and `packages/server/markets-core` exit 0 (with `TMPDIR` under `/dev/shm`).
- **Verification:** `grep -nE 'getOrThrow|orDie'` over all 4 files returns no matches, 4 package `typecheck` tasks pass, existing property/unit tests pass unchanged, and `git diff --name-only` lists only these 4 files.

### PR10: `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1` suppression partition 1

- **Reason for separate PR:** `R16` requires six file-partitioned `Y-PROD-SUPPRESSIONS-*` PRs with zero shared file. `PR10` is partition 1 (`Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-1`), source-only non-grader cleanup (`SF-GATE-5` / `SF-GATE-6` clean-tree prerequisite before `Y-GATE-NO-SUPPRESSION`).
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U10. Clean suppressions bucket 1 (contracts/db/edge-routing)

- **Goal:** Remove every `oxlint-disable` directive from the 8 assigned files and repair the underlying type/lint findings without suppressions or behavior changes.
- **Requirements:** R16 (catalog `Y-PROD-SUPPRESSIONS-*` partition).
- **Dependencies:** none.
- **Files:**
  - `packages/contracts/markets-v1/src/snapshot.ts`
  - `packages/contracts/markets/src/catalog/market-catalog.ts`
  - `packages/contracts/shared/src/freeze-compare.ts`
  - `packages/contracts/shared/src/snapshot.ts`
  - `packages/contracts/shared/src/unimplemented.ts`
  - `packages/server/control-plane-db/src/better-auth-schema.ts`
  - `packages/server/edge-routing-support/src/firewall-rule.ts`
  - `packages/server/edge-routing-support/src/redirect-rule.ts`
- **Approach:**
  1. Capture each owning package's current `pnpm --filter <pkg> lint` diagnostics before removing comments so every suppressed rule's exact printed message and Fix line is read (owner rule on exact replacements).
  2. Apply rule-specific repairs: add the pipeable overload signature required by `effecttsgo/missing-pipeable-signature` (5 files: `freeze-compare.ts`, `snapshot.ts` line 139, `unimplemented.ts` lines 35 and 86, `firewall-rule.ts` and `redirect-rule.ts` lines 39); reduce `eslint/complexity` in `market-catalog.ts` by extracting one small pure helper per projection group; replace `consistent-type-assertions`/`ban-unknown` on JSON Schema literals in `markets-v1/src/snapshot.ts` and `shared/src/snapshot.ts` line 1 with `Schema` definitions or a typed `JsonSchema` structure whose fields use `Record<string, ...>`/`unknown` only where rule allows (never `as`); for `better-auth-schema.ts:34` (upstream `@better-auth/oauth-provider` 1.7.6 `openapi` type mismatch) construct the object to satisfy the provider's exact expected field type via its exported schema or typed parameter instead of `as`.
  3. Delete all 8+ disable comment lines/blocks in these 8 files (including file-top `oxlint-disable` on line 1 of the two snapshot files). Add zero new disable comments and zero new `as`/`as unknown as`/`@ts-expect-error`.
- **Patterns to follow:** existing pipeable overload signatures and `Schema.Struct` definitions in neighboring files of the same packages.
- **Test scenarios:**
  - Zero remaining suppressions: scan of the 8 files finds 0 `oxlint-disable` or `eslint-disable` strings and 0 `as unknown as`.
  - Targeted lint and typecheck: `pnpm --filter <pkg> lint` and `pnpm --filter <pkg> typecheck` pass for each owning package (`packages/contracts/markets-v1`, `packages/contracts/markets`, `packages/contracts/shared`, `packages/server/control-plane-db`, `packages/server/edge-routing-support`).
  - Regression tests: existing unit tests (`vitest run --project test`) of the touched packages pass unchanged (pure type/structure refactor preserves schema JSON and rule outputs).
- **Verification:** package `lint` and `typecheck` pass, targeted unit tests pass with `TMPDIR` under `/dev/shm`, and `git diff --name-only` is a subset of the 8 listed files with zero config edits.

### PR11: `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2` suppression partition 2

- **Reason for separate PR:** `R16` six-partition isolation. `PR11` is partition 2 (`Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-2`), holding only its 8 assigned source files and zero files of any other partition or grader.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U11. Clean suppressions bucket 2 (zone/bot, market identity, posthog, session, worker-iac, app-threads)

- **Goal:** Remove all disable directives from these 8 files and satisfy the flagged lint rules in code.
- **Requirements:** R16 (catalog `Y-PROD-SUPPRESSIONS-*` partition).
- **Dependencies:** none.
- **Files:**
  - `packages/server/edge-routing-support/src/zone-bot-management.ts`
  - `packages/server/markets-pg/src/history/market-identity.ts`
  - `packages/server/posthog/src/posthog-feature-flag.ts`
  - `packages/server/posthog/src/posthog-project.ts`
  - `packages/server/session-auth/src/mcp-access-token.ts`
  - `packages/server/session-auth/src/request-scope.ts`
  - `packages/server/worker-iac-deploy/src/response-headers-rule.ts`
  - `stacks/apps/src/app-threads/app-threads-store.ts`
- **Approach:**
  1. Run package `lint` on each touched package first to read exact `effecttsgo/lazy-effect`, `missing-pipeable-signature`, `no-native-map-in-effect` / `no-native-set-in-effect`, and `consistent-type-assertions` diagnostics.
  2. Apply exact rule fixes: pipeable overload signatures on the alchemy `Resource` constructor helpers (`zone-bot-management.ts:31`, `posthog-feature-flag.ts:31`, `posthog-project.ts:22`, `response-headers-rule.ts:38`); `Effect.suspend`/lazy constructor shape prescribed by `lazy-effect` on fresh JWKS refetch (`mcp-access-token.ts:29`) and zero-arg RPC methods (`app-threads-store.ts:73, 76, 79`); Effect-native collection or synchronous pure helper outside `Effect.gen` generator body per `no-native-map-in-effect` message (`market-identity.ts:1` file-wide block — keep changes inside this file only, never wrap Effect yields in native Map callbacks inside the generator); replace brand-erasure cast in `request-scope.ts:8` by routing minting through `RequestScope.of` or constructing with the brand's declared factory so no `as` is needed.
  3. Remove every disable comment in these 8 files and add none.
- **Patterns to follow:** existing pipeable `Resource` declarations and `Effect.suspend` lazy RPC handlers in sibling files of the same packages.
- **Test scenarios:**
  - Zero disable directives and zero `as unknown as` in all 8 files (script scan exit 0 on condition).
  - Package `lint` and `typecheck` pass for `packages/server/edge-routing-support`, `packages/server/markets-pg`, `packages/server/posthog`, `packages/server/session-auth`, `packages/server/worker-iac-deploy`, and `stacks/apps`.
  - Existing unit tests of `request-scope`/`mcp-access-token`/`market-identity`/`app-threads` (found by `Test Discovery` next to the modules) pass unchanged with `TMPDIR` under `/dev/shm`.
- **Verification:** package `lint`/`typecheck` and targeted unit tests pass, 0 disable strings remain, and `git diff` touches only the 8 listed files.

### PR12: `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3` suppression partition 3

- **Reason for separate PR:** `R16` six-partition isolation. `PR12` is partition 3 (`Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-3`), holding only its 8 assigned source files and zero files of any other partition or grader.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U12. Clean suppressions bucket 3 (shared-app-room, storage, serving, bindings, markets v1 part 1)

- **Goal:** Remove all disable directives from these 8 files by applying the exact lint fixes and typed schemas.
- **Requirements:** R16 (catalog `Y-PROD-SUPPRESSIONS-*` partition).
- **Dependencies:** none.
- **Files:**
  - `stacks/apps/src/shared-app-room/shared-app-room.ts`
  - `stacks/builder/src/account/builder-account-storage.ts`
  - `stacks/connections/src/rpc/serving.ts`
  - `stacks/markets/src/bindings.ts`
  - `stacks/markets/src/store/demand-queue.ts`
  - `stacks/markets/src/v1/asks.ts`
  - `stacks/markets/src/v1/catalog.ts`
  - `stacks/markets/src/v1/newest-entry.ts`
- **Approach:**
  1. Run owning packages' `lint` first to get exact `effecttsgo/lazy-effect`, `typescript/consistent-type-assertions`, `typescript/no-unsafe-assignment`, `@systemfsoftware/cell-architecture/ban-unknown`, and any file-header rule codes before removing directives (file-header `/* oxlint-disable ... */` lines suppress specific listed rule IDs — capture that full list per file so no rule re-trigger is missed).
  2. Fix `lazy-effect` sites (`shared-app-room.ts:101, 104`, `builder-account-storage.ts:31, 35, 37`) using the lazy `Effect` constructor named by the rule message so each RPC call still produces a fresh effect per invocation (behavior preserved).
  3. Replace type assertions and unsafe assignments in `serving.ts:44, 83` (RPC group/service set narrowing across `Exclude` tags) with typed handler maps or `S.decode`/`Match` narrowing helpers that return concrete types without `as`. In `bindings.ts` and the four `stacks/markets` files, replace `any`/`unknown` intermediate values with typed row/binding interfaces from `effect` `Schema` decoders or explicit narrow generic types so neither `consistent-type-assertions` nor `no-unsafe-assignment` nor `ban-unknown` fires. Remove all disable comments including line-1 blocks.
- **Patterns to follow:** typed RPC handler construction in other `stacks/connections` modules and `Schema` row decoding in `stacks/markets/src/v1/`.
- **Test scenarios:**
  - Zero `oxlint-disable`/`eslint-disable` and zero `as unknown as` in all 8 files.
  - `pnpm --filter` `lint` and `typecheck` pass for `stacks/apps`, `stacks/builder`, `stacks/connections`, and `stacks/markets`.
  - Targeted existing unit tests for `serving`, `demand-queue`, `asks`, `catalog`, `newest-entry`, and `shared-app-room` (the non-sleep logic or full unit suite of `stacks/markets` and `stacks/connections`) pass unchanged with `TMPDIR` under `/dev/shm`.
- **Verification:** package `lint`/`typecheck` and targeted unit tests pass, 0 disable strings remain, and `git diff --name-only` lists only the 8 files.

### PR13: `Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4` suppression partition 4

- **Reason for separate PR:** `R16` six-partition isolation. `PR13` is partition 4 (`Y-PROD-SUPPRESSIONS-LAZY-OR-OTHER-4`), holding only its 4 assigned files (including the fixture helper `rpc-stand-in.ts`, which is not a `.test.ts` file) and zero files of any other partition or grader.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U13. Clean suppressions bucket 4 (markets request-reads, row-encoding, email OTP, story rpc-stand-in)

- **Goal:** Remove all disable directives from these 4 files with sound types and zero config edits.
- **Requirements:** R16 (catalog `Y-PROD-SUPPRESSIONS-*` partition).
- **Dependencies:** none.
- **Files:**
  - `stacks/markets/src/v1/request-reads.ts`
  - `stacks/markets/src/v1/row-encoding.ts`
  - `stacks/platform/src/email-sign-in/email-otp-api.ts`
  - `stacks/public-site/src/__tests__/__fixtures__/story-world/rpc-stand-in.ts`
- **Approach:**
  1. Read full line-1 rule lists in `request-reads.ts` and `row-encoding.ts` (which also list `effecttsgo/any-type` on `request-reads.ts` per suppression scan) and `email-otp-api.ts` / `rpc-stand-in.ts` directive scopes, and run package `lint` to see every hidden error once directives are removed.
  2. Fix `effecttsgo/any-type` by replacing explicit `any` parameter/return types with concrete types or `unknown` narrowed immediately via `Schema` (`Schema.decodeUnknown` or type guards) — note replacing `any` with `unknown` must not trip `ban-unknown`, so decode directly to the concrete domain type via `Schema` rather than leaving bare `unknown` annotations.
  3. In `row-encoding.ts`, type the decoded row fields with their real primitive/column types at the decode boundary so row encoders accept typed values instead of asserting shapes. In `email-otp-api.ts:13` and `rpc-stand-in.ts`, type the better-auth plugin options or RPC stand-in handlers against their library interfaces directly (using `satisfies` or explicit typed parameter annotations, never `as`). Remove all directives in these 4 files and add none.
- **Patterns to follow:** `Schema` row decoding patterns in `stacks/markets` and typed `Rpc` test doubles in neighboring `stacks/public-site` fixtures.
- **Test scenarios:**
  - Zero disable directives and zero `as unknown as` across all 4 files.
  - `pnpm --filter` `lint` and `typecheck` pass for `stacks/markets`, `stacks/platform`, and `stacks/public-site`.
  - Existing unit tests covering `row-encoding`/`request-reads` and `stacks/public-site` story world unit tests (where applicable without browser run) pass with `TMPDIR` under `/dev/shm`; browser/story rendering itself is left to CI or noted unrun locally.
- **Verification:** package `lint`/`typecheck` pass, 0 disable strings remain, and `git diff` touches only these 4 files.

### PR14: `Y-PROD-SUPPRESSIONS-OTHER-1` operator-view pipeable cleanup

- **Reason for separate PR:** `R16` six-partition isolation. `PR14` is partition 5 (`Y-PROD-SUPPRESSIONS-OTHER-1`), holding only `stacks/apps/src/operator-view/operator-view-store.ts`.
- **Waits on:** none (parallel PR cut from `origin/main`, file disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U14. Clean operator-view-store pipeable disable

- **Goal:** Remove the `eslint-disable-next-line @typescript-eslint/consistent-type-assertions` in `operator-view-store.ts` by fixing the flagged signature.
- **Requirements:** R16.
- **Dependencies:** none.
- **Files:**
  - `stacks/apps/src/operator-view/operator-view-store.ts`
- **Approach:**
  1. Read exact diagnostic at line 47 by running `stacks/apps` `lint` after deleting the line-47 `eslint-disable-next-line` comment.
  2. Apply the pipeable overload or typed parameter shape indicated by the diagnostic (`structure.md` unit pattern: pipeable overload signatures per rule output) so the cast disappears without changing runtime calls. Delete the directive line only after the code is clean.
- **Patterns to follow:** pipeable store method signatures in `stacks/apps/src/app-threads/` or neighboring stores.
- **Test scenarios:**
  - `operator-view-store.ts` contains 0 `eslint-disable` and 0 `oxlint-disable` and 0 `as` assertions on the changed line.
  - `stacks/apps` `typecheck` passes and existing `operator-view` unit tests (located by `Test Discovery`) pass with `TMPDIR` under `/dev/shm`.
- **Verification:** `stacks/apps` targeted `lint` on this file and `typecheck` pass, targeted unit tests pass, and `git diff` touches only this file.

### PR15: `Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1` double-cast partition

- **Reason for separate PR:** `R16` six-partition isolation. `PR15` is partition 6 (`Y-PROD-SUPPRESSIONS-TYPE-ASSERTION-1`), holding only its 8 `as unknown as` source files (6 workspace package files + 2 starter files outside root workspace globs).
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U15. Remove double casts (`as unknown as`) across 8 files including starter

- **Goal:** Eliminate all 14 `as unknown as` lines and their related `consistent-type-assertions`/`ban-unknown` directives in the 8 assigned files by using schema decode, typed AST surfaces, or generic row supertypes.
- **Requirements:** R16 (catalog `Y-PROD-SUPPRESSIONS-*` partition).
- **Dependencies:** none.
- **Files:**
  - `stacks/apps/src/desk-v1/desk-v1-ambient-code.ts`
  - `stacks/builder/src/agent/missing-import.ts`
  - `stacks/builder/src/language-model/xai-plan-language-model.ts`
  - `stacks/markets/src/v1/markets.ts`
  - `stacks/markets/src/v1/news.ts`
  - `stacks/platform/src/auth/index.ts`
  - `userland/saved-app-template/starter/src/data/day-weather.ts`
  - `userland/saved-app-template/starter/src/data/hooks.ts`
- **Approach:**
  1. Babel AST files (`desk-v1-ambient-code.ts:9`, `missing-import.ts:200`): use Babel's own exported AST node types from `@babel/types` (already installed transitively — check `package.json` before importing; if not a declared dependency, use `@babel/parser`'s exported `ParseResult`/`File` types without adding any dependency or editing `package.json`) with typed `type` guards (`node.type === ...`) narrowing nodes instead of casting parser output `as unknown as AstNode`. Remove line-1 `oxlint-disable` blocks and fix any `no-non-null-assertion` or `ban-unknown` findings by replacing non-null `!` with explicit guards.
  2. `xai-plan-language-model.ts:78, 80` (`correctedGenerateText(model)` / `correctedStreamText(model)`): give `correctedGenerateText` and `correctedStreamText` return types matching `LanguageModel.LanguageModel['generateText']` and `['streamText']` at their definitions so assigning them into the model object needs no assertion, and remove line-88/90 suppressions.
  3. `markets.ts:168, 953` and `news.ts:54, 120, 211, 294` (`Provenance`, `DiscoverAnswer['items']`, `NewsCatalog`, `MultiSourceProvenance`, `NewsItem`, `CalendarAnswer`): decode or construct through the existing Effect `Schema` for each domain type (`Schema.decodeUnknown`/`Schema.validate` at the provenance/news assembly seam or widen intermediate accumulator types to the exact domain interface) so object literals check structurally without `as unknown as` and file-level `oxlint-disable` lines can be deleted.
  4. `platform/src/auth/index.ts:182` (`PlatformAuthOptions['plugins']`): type the plugin array explicitly as `PlatformAuthOptions['plugins']` (or `satisfies` the element type) instead of `] as unknown as PlatformAuthOptions['plugins']`.
  5. Starter `day-weather.ts:47` and `hooks.ts:177, 314`: replace `as unknown as Row` with a `_tag` narrowing guard (or `Schema` decode on the tagged union) and change the map container from `Map<string, Entry<never>>`/`Entry<unknown>` variance casting to a non-generic base row-entry interface (common fields of all entries, declared locally in the module and never exported as a new public starter API) stored in `Map`, with readers narrowing on tag or decoding the payload via `Schema` so `hooks.ts:314` stores the base entry directly and `:177` narrows before `publishedOf`. Never use `any` or `as`.
- **Patterns to follow:** existing `_tag` tagged-union narrowing (`Match.value` / `Match.tag`) and `Schema` decoding used across `stacks/markets` and `userland/saved-app-template/starter/src/data/`.
- **Test scenarios:**
  - Zero `as unknown as`, zero `oxlint-disable`/`eslint-disable`, and zero `@ts-expect-error` in all 8 files (verified by comment/cast scan and package `lint`).
  - Package `lint` and `typecheck` pass for `stacks/apps`, `stacks/builder`, `stacks/markets`, and `stacks/platform`, and targeted unit tests for `desk-v1-ambient-code`, `missing-import`, `xai-plan-language-model`, and markets v1 pass with `TMPDIR` under `/dev/shm`.
  - Starter verification: the 2 starter files pass standalone `tsc`/`typecheck` against starter's `tsconfig.app.json` (running inside a `/dev/shm` copy with dependencies installed from the existing store so tracked lockfiles and `starter/node_modules` in repo are not dirtied if absent) and root `./node_modules/.bin/oxlint` on both files exits 0.
- **Verification:** all checks above pass, `git diff` touches only the 8 source files (zero `package.json` or lockfile changes), and CI `static`/`build` starter-dependent checks stay green.

### PR16: `Y-PROD-NO-SLEEPS-CLEANUP` replace fixed sleeps in 6 test files

- **Reason for separate PR:** implements catalog item `Y-PROD-NO-SLEEPS-CLEANUP` (`R20` cleanup half) only — non-grader test-only files, separated from grader `Y-GATE-NO-SLEEPS` per `SF-GATE-6` and from `PR1`–`PR15`/`PR17` for rollback separability.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U16. Replace 13 `Effect.sleep` calls in 6 test files with condition waits

- **Goal:** Remove all 13 `no-sleeps` `effectSleep` findings across the 6 test files by waiting on actual conditions, latches, or test-clock/schedule combinators while keeping every assertion unchanged.
- **Requirements:** R20 (`Y-PROD-NO-SLEEPS-CLEANUP` half).
- **Dependencies:** none.
- **Files:**
  - `packages/server/worker-primitives/src/__tests__/hosted-object.test.ts`
  - `stacks/apps/src/shared-app-room/__tests__/shared-app-room.test.ts`
  - `stacks/billing/tests/the-deployed-billing-worker.integration.test.ts`
  - `stacks/builder/tests/builder-settings-and-pictures.integration.test.ts`
  - `stacks/connections/tests/app-connectors.integration.test.ts`
  - `stacks/home-writer/tests/writer.integration.test.ts`
- **Approach:**
  1. Read each test's surrounding body and its layer/runtime (determine whether unit tests provide `TestClock` or real-time fibers, and what condition each sleep waits for — reading ready state, mailbox delivery, or retrying a condition). Rule message verbatim from `packages/toolchain/oxlint-plugin/src/no-sleeps.ts` `effectSleep`: "Wait for the condition instead: `Effect.repeat` with a schedule, or a `TestClock` adjustment."
  2. For condition polling (`writer.integration.test.ts:99` loop and retry checks in the other integration tests), replace sleep-then-recurse with `Effect.repeat`/`Effect.loop` bounded by `Schedule` with a maximum recurrence cap and an explicit assertion or timeout failure if the condition never becomes true (never an unbounded retry that hangs the suite). In vitest non-Effect assertions use `vi.waitFor` only if `no-sleeps` permits (`vi.waitFor` is not an `Effect.sleep` CallExpression so rule passes and rule message for timers names `vi.waitFor(...)`).
  3. For `shared-app-room.test.ts` line 63 (`standing: () => Effect.suspend(() => Effect.as(Effect.sleep(held.judging), held.standing))`) and its 100/50ms sleeps: replace timed choreography with deterministic synchronization (`Effect.Deferred` or `Effect.makeLatch` handshake opened by the test step that reaches the expected room state, or `TestClock.adjust` when the test runs under `TestClock`) that preserves the exact ordering the test asserts. For `hosted-object.test.ts` 1ms sleeps used to let async delivery settle, replace with awaiting the concrete delivery promise/condition or bounded condition repeat rather than fixed duration.
  4. Touch only these 6 test files. Change no assertion expectations, delete no test case, and edit zero rule/config/`package.json` files.
- **Patterns to follow:** condition-wait and bounded `Schedule` patterns already in sibling tests under `packages/server/worker-primitives` and `stacks/apps` (search `Effect.repeat` and `vi.waitFor` in neighboring tests before writing).
- **Test scenarios:**
  - Rule pass on touched files: run `oxlint` with `younna/no-sleeps` at `'error'` (using `packages/toolchain/oxlint-plugin/dist/index.mjs` plugin) on all 6 files -> 0 `no-sleeps` findings (baseline measured 13 `effectSleep` findings at planning time).
  - In-process unit tests pass deterministically: run `vitest run --project test` on `hosted-object.test.ts` and `shared-app-room.test.ts` three consecutive times with `TMPDIR` under `/dev/shm` -> all 3 runs green (proves no timing flake introduced).
  - Package typecheck/lint on touched stacks (`worker-primitives`, `stacks/apps`, `stacks/billing`, `stacks/builder`, `stacks/connections`, `stacks/home-writer`) pass.
  - The 4 integration test files execute in CI `integration` / merge-queue `test:integration` (too heavy to run 4 Worker/Postgres integration suites locally on shared host per `AGENTS.md` and `SF-GATE-5` heavy allowance); recorded in review-brief `gaps` until CI runs them.
- **Verification:** `no-sleeps` reports 0 on the 6 files, both unit test files pass 3 consecutive runs, typecheck passes, and `git diff` touches only the 6 test files with no weakened assertion (`git diff` reviewed line by line).

### PR17: `Y-DOC-TRUTH` explainer links and glossary headings

- **Reason for separate PR:** implements catalog item `Y-DOC-TRUTH` (`R26`) only — non-grader `docs/explainers/what-desk-is.md` and `CONCEPTS.md` edits with no code, test or grader files, and not carrying the plan document (which ships in `PR7`) so `PR17` contains only its catalog files.
- **Waits on:** none (parallel PR cut from `origin/main`, files disjoint from all other `PR1`–`PR17` groups). Deployment that must be live before merge: none.

### U17. Repair explainer links and deduplicate glossary headings

- **Goal:** Fix the three verified broken links and dead rule IDs in `docs/explainers/what-desk-is.md` and make every H2/H3 heading in `CONCEPTS.md` unique while keeping every definition body intact.
- **Requirements:** R26 (`Y-DOC-TRUTH`; `no-prose` keep every claim).
- **Dependencies:** none.
- **Files:**
  - `docs/explainers/what-desk-is.md`
  - `CONCEPTS.md`
- **Approach:**
  1. `docs/explainers/what-desk-is.md` line 123: replace link `[The Desk's rules](../../packages/contracts/desk-v1/RULES.md)` with links to `../../packages/contracts/desk-v1/src/version-record.schema.ts` and `../../packages/contracts/desk-v1/src/attempt.schema.ts` (both verified tracked on main). Read those two schema files and name their real exported schema/field names for one-version-per-app and attempt index, dropping the dead `DK-7` and `DK-6` codes.
  2. Line 124: replace `The bar is \`barOf\` in [judge-gate.ts](../../packages/server/desk-evidence/src/judge-gate.ts).`with`The bar is \`versionMarkOf\` in [judge-record.ts](../../packages/server/desk-evidence/src/judge-record.ts).`(`export const versionMarkOf`verified in`judge-record.ts`). Replace link target`../../stacks/platform/src/desk-v1/desk-v1-service.ts`with`../../stacks/apps/src/desk-v1/desk-v1-service.ts`(verified tracked on main), keeping link text`[desk-v1-service.ts]` unchanged.
  3. `CONCEPTS.md` first merge: merge the two `## Account erasure` sections (lines 3 and 388) into one `## Account erasure` section — keep the `## Account erasure` H2 once, place the prose paragraphs of the second section's inner `### Account erasure` directly under it (folding the redundant inner H3 line), keep the 5 bullet definitions (`Erasure manifest`, `Erasure participant`, `Allowance standing`, `Account block`, `Deletion receipt`) and `### Retention exception` and all paragraphs verbatim, and keep the file's header blockquote in its single canonical position near the top. Do not delete any non-heading body line.
  4. `CONCEPTS.md` disambiguation of two same-named concepts: rename the second `### Egress pool` (line 275, body about "named, attributed pool of egress addresses") to `### Egress address pool` keeping its body verbatim, and rename the second `### Release` (line 414, body about removal of archived market history) to `### History release` keeping its body verbatim. Leave the first `### Egress pool` (line 194) and first `### Release` (line 322) headings and bodies unchanged. Check `CONCEPTS.md` body references to `**Release**` or `**Egress pool**`: leave inline bold term mentions unchanged (they refer to domain terms, not anchors) and change no markdown anchor links.
  5. Create zero new `.md` files (so `no-markdown-under-code` is unaffected).
- **Patterns to follow:** `CONCEPTS.md` existing H3 + paragraph glossary entry format (as used at lines 4–11 and 196–197).
- **Test scenarios:**
  - Link check: Python script resolving every relative `](...)` in `docs/explainers/what-desk-is.md` against `os.path.normpath` finds 0 non-existent targets (pre-edit baseline had exactly 3 broken targets, all three now fixed) and `grep` finds 0 `DK-7`/`DK-6`/`barOf` stale citations on the edited lines.
  - Heading uniqueness: Python scan of `^##` and `^###` strings in `CONCEPTS.md` yields a `Counter` with max value 1 (`## Account erasure` count == 1, `### Egress pool` count == 1, `### Egress address pool` count == 1, `### Release` count == 1, `### History release` count == 1).
  - No definition loss: count of non-empty non-heading lines in `CONCEPTS.md` after edit is >= main's count (`diff` contains zero removed body bullet or paragraph lines except line-joins that preserve every word — verify word multiset of non-heading body text is unchanged or superset).
- **Verification:** all three Python checks pass and `git diff` touches only `docs/explainers/what-desk-is.md` and `CONCEPTS.md` among non-plan files (plan file is committed in `PR7` alongside `U7`, never in `PR17`).

---

## Verification Contract

All local commands run outside `nix develop` for `git commit`/`git push` (repo `AGENTS.md`) and with flake `bend` on `PATH` only for Bend `build`/`test` calls (`U3`). Test and scratch commands export `TMPDIR=/dev/shm/<unique-name>` and remove that directory afterward. Never use `PRE_PUSH_BREAK_GLASS`, never pass `--no-verify` to push, and never run a full repository test suite or e2e suite on this shared host (`AGENTS.md`).

| Scope                                                      | Concrete command / check                                                                                                                                                                                                                                                                       | Applies to                             | Done signal                                                                                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Shell syntax and lock self-test                            | `bash -n scripts/affected-integration scripts/check` and `TMPDIR=/dev/shm/lock-test bash scripts/locked-surfaces.test`                                                                                                                                                                         | U1, U2 (and global pre-ship)           | exit 0                                                                                                           |
| Locked / protected path isolation                          | `git diff origin/main -- scripts/locked-surfaces scripts/locked-surfaces.test stacks/builder/test-types/the-builder-acts-through-code-mode.tst.ts scripts/settings-lock scripts/settled-settings.json scripts/settings-lock-status .github/workflows/settings-lock.yml .mergify.yml CLAUDE.md` | Every PR group                         | empty diff                                                                                                       |
| Grader-only / non-grader file purity                       | `git diff --name-only origin/main...HEAD` checked per PR group against its declared file set in `## Implementation Units` (PR7 also allows `docs/plans/2026-12-30-1451-refactor-maximalism-contract-plan.md`)                                                                                  | Every PR group                         | exact subset/equality match, zero grader files in PR7 and zero non-grader files in PR1–PR5 (PR6 only its 1 file) |
| Targeted package static checks                             | `pnpm turbo run typecheck lint --filter <pkg>` (outside full-repo runs; `ionice -c3 nice -n 15` on heavier runs)                                                                                                                                                                               | U7, U9–U16 owning packages             | exit 0                                                                                                           |
| Targeted unit tests                                        | package `vitest run --project test <files or package>` with `TMPDIR` in `/dev/shm` (U16 unit files run 3 consecutive times)                                                                                                                                                                    | U7–U15 unit suites; U16 two unit files | exit 0, 0 deleted/weakened assertions                                                                            |
| Custom oxlint rules spot check                             | `oxlint --config /dev/shm/<cfg>.json` loading `jsPlugins: [{ name: 'younna', specifier: '<abs>/packages/toolchain/oxlint-plugin/dist/index.mjs' }]` with `younna/unit-test-no-io`, `younna/unit-test-home`, or `younna/no-sleeps` at `'error'`                                                 | U8, U16                                | 0 diagnostics on target files                                                                                    |
| Test discovery only (no local heavy integration execution) | `./node_modules/.bin/vitest list --filesOnly --project integration` in `stacks/billing` and `stacks/type-checker`                                                                                                                                                                              | U7                                     | all 9 new `tests/` paths listed, 0 old `src/` paths listed                                                       |
| Suppression / cast residue scan                            | Python AST/comment scan of touched source files for `oxlint-disable`, `eslint-disable`, `as unknown as`, `@ts-expect-error`, plus `grep -nE 'getOrThrow\|orDie'` on the 4 workflow files                                                                                                       | U7, U8 (no config files), U9–U15       | 0 matches in owned files                                                                                         |
| Bend build/test and tamper refusal                         | package `build` (prints no `ALL PROOFS CHECK`, emits `dist/Core.mjs`) and `pnpm --filter <pkg> test` (`ALL PROOFS CHECK`), plus `LAWS.bend` newline tamper in `/dev/shm` failing `test`                                                                                                        | U3                                     | clean pass and tamper exit non-zero                                                                              |
| Doc/link/glossary integrity                                | Python relative-link resolver, H2/H3 `Counter` uniqueness check, and non-heading word multiset superset check                                                                                                                                                                                  | U4, U5, U6, U17                        | 0 broken links, unique headings, no claim lost                                                                   |
| CI and merge-queue gates                                   | `.github/workflows/static.yml` `static` job, `integration` job (when selected — mandatory for U7 moved integration files and U16 integration files before merge), `settings-lock` status, `checks / check` on Mergify draft                                                                    | Every PR group                         | `check-success` on head; `SF-GATE-5` heavy clean-tree allowance uses CI                                          |

`ce-test-browser` applicability: none of `PR1`–`PR17` changes rendered UI markup, styles, or browser screens. `U15` and `U13` touch only internal data-access, email-OTP typing, and story-world helper modules without changing rendered screens. Browser verification in `lfg` step 8 therefore runs as a scoped check of whether UI changed and records no UI change rather than launching a browser e2e run on the shared host.

---

## Definition of Done

Global completion criteria for active local work (`PR1`–`PR17`) and this run's cross-repo pass:

- All 17 active units `U1`–`U17` are implemented inline and verified with the concrete checks in `## Verification Contract`, with every unit's verification result recorded in `ce-work`'s `verification_evidence`.
- Seventeen parallel PRs from this repository exist on GitHub (`PR1`–`PR17`, one per unit `U1`–`U17` matching the 17 local Wave-1 catalog PR ids, with `PR10`–`PR15` being R16's six file-partitioned `Y-PROD-SUPPRESSIONS-*` PRs with zero shared file), each based directly on current `origin/main`, each touching only its group's declared files (with `PR7` also carrying `docs/plans/2026-12-30-1451-refactor-maximalism-contract-plan.md`), and each satisfying `SF-GATE-5` grader-only or non-grader file isolation on its diff against `main`.
- Zero locked-surface files (`scripts/locked-surfaces`, `scripts/locked-surfaces.test`, `stacks/builder/test-types/the-builder-acts-through-code-mode.tst.ts`), zero `settled-settings.json` protected files, `.mergify.yml`, and `CLAUDE.md` are modified in any PR.
- Zero new disable directives, `as` widening casts, `as unknown as`, or `@ts-expect-error` were added anywhere, and every touched file in `U10`–`U15` is completely free of them. No `LAWS.bend`, `PROOF.bend`, or `FREEZE.json` content changed.
- Every PR group has passed `ce-simplify-code` (where in scope — skipped per rule on docs-only/prose scopes) and `ce-code-review` (`mode:agent plan:<this-plan>`), with step-5-eligible findings applied, re-verified, and committed before push, and any remaining findings written into the PR body's `## Unapplied review findings` section (`lfg` step 6).
- Each PR is reviewed and approved through `pr_review` following `pr-review-approve` (`start_review`, Helium `review` ask if `start_review` returns `High`/`Low`, `submit_verdict` approving as `kiro-systemf[bot]` with zero open P0/P1 or refuted dispositions accepted by the gate). Each PR's CI (`static`, `settings-lock`, and `integration` where triggered) has been driven to a decided state via `ce-babysit-pr mode:pipeline`. If Mergify auto-queues or merges a PR because its configured conditions are met after bot approval, that is recorded as Mergify's action. This run itself runs no manual merge command.
- Cleanup criterion: no dead-end probes, temporary oxlint config files, scratch copies, `/dev/shm` temp folders, or abandoned edits remain in any repository worktree or temp directory. All implementation worktrees used to push `PR1`–`PR17` are clean after their PR branches are pushed (worktree removal via `wt` after CI decision only for branches that are fully pushed and merged or cleanly recorded with URLs).
- Cross-repo follow-through reported honestly in close-out: for the 9 cross-repo Wave-1 PRs built in their own worktrees (`KTD3` and `### Cross-Repository Wave-1 Pass`), each is pushed, opened, reviewed and approved through its repository's `pr_review` route and driven to decided CI, or reported with the exact external blocker (e.g. GitHub 403 push/role refusal naming repo, PR and command per standing GitHub-refusal law — never retried under another credential). Never call an unmerged PR "shipped".
- **`R32` deferral and run stop boundary:** `R32` (all 47 catalog PRs merging into their target base branches in topological `depends_on` order) is the multi-run end-state outcome and is **not** claimed as met by this run. This run's completion bar is the 17 local PRs (`PR1`–`PR17`) plus the 9 cross-repo Wave-1 PRs opened, approved (or carrying an exact recorded blocker), and CI-decided; Mergify owns merges and `lfg` never merges by hand. The remaining Waves 2–6 PRs (whose merge/npm waits are listed under `### Deferred to Follow-Up Work`) are explicitly deferred to a follow-up `ce-plan`/`ce-work` run after those upstream merges and published npm version V clear; once those conditions exist, that follow-up run owns R32's completion.

Per-unit done signals:

- `U1`–`U2`: clean `bash -n`, clean-tree `scripts/locked-surfaces.test` and `settings-lock` pass, and scratch planted-failure refusal checks fail with non-zero exit.
- `U3`: all 13 cores `build` and `test` pass with flake `bend` and tamper tests fail, `pnpm-lock.yaml` unchanged.
- `U4`–`U6`, `U17`: zero broken relative links in edited files, zero `DEPLOYMENT.md` references in `deploy-stacks`, unique `CONCEPTS.md` H2/H3 headings with no lost body claims.
- `U7`: all 9 integration tests listed by `vitest list` under `tests/`, zero old `src/` paths, typecheck/lint/unit tests pass, zero manifest/tsconfig edits.
- `U8`: 8 renames at 100% content similarity, unit tests and `unit-test-no-io`/`unit-test-home` pass on all 8 new paths.
- `U9`: 0 `getOrThrow`/`orDie`/`throw` in all 4 workflow files, 4 package typechecks and existing property/unit tests pass unchanged.
- `U10`–`U15`: 0 suppressions/casts in owned files, package `lint` and `typecheck` and targeted unit tests pass.
- `U16`: `younna/no-sleeps` reports 0 on all 6 files, unit test files pass 3 consecutive runs, assertions unchanged, integration execution delegated to CI and reported in brief `gaps` until green.
