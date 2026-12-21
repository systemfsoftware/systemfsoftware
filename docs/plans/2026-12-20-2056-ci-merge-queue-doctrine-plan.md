---
title: Run repository CI checks on merge-queue drafts only - Plan
type: ci
date: 2026-12-20
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Run repository CI checks on merge-queue drafts only - Plan

> **Supersession (owner, 2026-12-21):** "PRs still need a changeset check. the merge queue ci handoff was too aggressive." `.github/workflows/changeset-check.yml` runs on every ordinary pull request again. R1's no-runner-consuming-job rule and the Success Criteria line requiring Changeset Check to be skipped on an ordinary probe PR no longer hold for the changeset check; `ci.yml`, `nix.yml`, plan-only and conflict handling stay queue-draft/main only.

## Goal Capsule

- **Objective:** An ordinary pull request to systemfsoftware/systemfsoftware consumes no CI runner and runs no repository CI validation; every merge decision is validated on the Mergify queue draft (`mergify/merge-queue/*`) that will actually merge, while main pushes keep the full per-change suite.
- **Means:** Gate this repository's CI workflow jobs to queue drafts, main pushes and manual dispatch; move the metadata checks that previously gated queue entry to the draft and into `merge_conditions`; preserve required check names and external reusable-workflow contracts (KTD1–KTD5).
- **Authority:** the confirmed request and scope come first, then the repository's `AGENTS.md` Surface Classes, then this plan's KTDs. Where the code contradicts the brief, the code is the fact, and the contradiction is recorded below.
- **Execution profile:** one PR in systemfsoftware/systemfsoftware. `.github/` Evaluator changes land in their own commit, apart from the doctrine edits in `AGENTS.md` (Surface Classes). No product code changes.
- **Stop conditions:**
  - Stop if a required check name cannot be emitted on a queue draft without breaking a pinned consumer's reusable-workflow contract.
  - Stop if Mergify still requires a repository CI check on the PR itself to enter a queue.
- **Who finishes:** the implementer pushes the PR and watches its queue draft. Mergify merges only when the draft's merge checks pass (REPO-D1). No separate owner approval or merge step.

---

## Product Contract

### Summary

Ordinary pull requests go through review and Mergify's merge protections only; they run no repository CI validation. Validation runs on the queue draft (`mergify/merge-queue/*`) and on pushes to `main`, using the existing per-change suite. The metadata checks that currently gate queue entry — plan-only, commitlint, changeset intent and conflict handling — move to the draft as merge conditions. The repository-local PR fast path and its dead machinery are deleted.

### Problem Frame

`ci.yml` currently triggers on every `pull_request` and runs either the `local` profile with `static`, `gritlint`, `layers` and `affected` lanes, or the full per-change suite on `main`. It also runs the conflict check, conflict watcher and plan-only check on ordinary PRs. `commitlint.yml` and `changeset-check.yml` run on every PR. `nix.yml` already skips non-draft PRs through a job condition.

The Mergify queue draft reruns the authoritative per-change suite, the Nix compare and the conflict watcher after rebasing and batching. Ordinary PR CI therefore duplicates work on a different commit than the one that merges, while consuming shared runners.

Two facts from a real queue draft shape the move:

- On draft PR #1263, `not a plan-only pull request` was skipped because its condition excludes `mergify/merge-queue/*`; it must run on the draft once it is a merge condition.
- On the same draft, `commitlint / lint PR commits` failed on the synthetic merge commit `Merge of PR 1261`, even though the source commits were conventional. Linting the draft's raw range would block every ordinary merge.

### Requirements

**Ordinary pull requests and main**

- R1. A `pull_request` event whose head ref is not under `mergify/merge-queue/` schedules no runner-consuming validation job in this repository's workflows. Review-gate and Mergify protection checks owned outside this repository remain unchanged.
- R2. Queue drafts run every existing validation: the full per-change suite, Nix compare, conflict abort, plan-only, commitlint and changeset intent. Pushes to `main` and manual dispatch run the full per-change suite; `main` keeps its existing Nix and release workflows.
- R3. `ci.yml` carries no `local` profile or `affected` lane path; every `ci.yml` run uses the per-change profile.

**Merge policy**

- R4. Both `.mergify.yml` queue rules (`subtree` and `default`) decide queue entry on review gate or owner approval and the existing subtree/title guards only. No repository CI check remains in `queue_conditions`.
- R5. Both queue rules' `merge_conditions` require the checks that must pass before merge, preserving the existing check names: `build · lint · typecheck · test / the gate (pnpm check:ci)`, `nix / outputs match across systems`, `abort on mid-run merge conflict`, `not a plan-only pull request`, `commitlint / lint PR commits` (or skipped), and `changeset · shared tooling / a publishable-package change needs an intent` (or skipped).
- R6. Commitlint on a queue draft validates the queued source commits and ignores Mergify's synthetic merge commits. A draft with valid source commits passes; a draft with a non-conventional source commit fails.

**Compatibility and cleanup**

- R7. Shared reusable workflows keep their existing inputs, defaults and behavior for pinned callers. The only shared change is an additive optional commitlint input whose default preserves current behavior.
- R8. Dead repository-local PR-only CI machinery and its references are removed rather than left unreachable.
- R9. The CI runbook and delivery doctrine in `AGENTS.md` and `.github/AGENTS.md` describe PRs as review-only and the queue draft as the validation point.

### Key Decisions

- **Ordinary PRs run no repository CI validation; metadata checks move to the queue draft.** (session-settled: user-approved — chosen over leaving commitlint, changeset, plan-only or conflict checks on PRs: PRs are review-only and every check runs on the draft that merges.) Governs R1, R2, R4, R5.
- **Only this repository's callers stop PR mode; reusable contracts stay backward-compatible.** (session-settled: user-approved — chosen over migrating every consumer repository in this change: the request targets this repository and pinned callers must not break.) Governs R7.
- **Re-home existing checks; do not rebuild the runner topology into the single-runner preflight/Jev shape.** (session-settled: user-approved — chosen over rebuilding into a two-job preflight and gate now: the request fixes where checks run, not their runner shape.) Governs R2, R6.

### Success Criteria

- An ordinary probe PR shows CI, Commitlint, Changeset Check and Nix workflow runs with every job skipped, and no successful repository CI check-run on the PR.
- That PR's Mergify queue draft shows successful checks for every name in R5, including plan-only and commitlint, before it merges.
- A planted non-conventional source commit fails `commitlint / lint PR commits` on a draft; a plan-only draft fails `not a plan-only pull request`.
- `pnpm check:local` exits 0 after the last edit.

### Scope Boundaries

- **In scope:** this repository's workflow callers (`ci.yml`, `commitlint.yml`, `changeset-check.yml`), `.mergify.yml`, the repository-local `.github/actions/checks-lane` hook, `.github/ci` deletion, and the doctrine/runbook files named in R9.
- **Out of scope:** changing PR behavior for consumers of pinned reusable workflows; the org-wide `.github` Mergify configuration and its Dependabot rule; runner labels, pool sizing or job topology; release workflows and consumer repositories.
- **Considered and not built:** dropping PR mode from the shared reusable workflows for every consumer. Why not: pinned consumers depend on their current behavior, and R7 keeps them unchanged.
- **Deferred to follow-up work:** the org `.github` Dependabot auto-approve rule if it requires a successful PR check (`#check-success >= 1`) and sees none after this change. It lives outside this repository; fix it there if a Dependabot probe shows it stuck.

### Sources

- `.github/workflows/ci.yml`, `.github/workflows/commitlint.yml`, `.github/workflows/changeset-check.yml`, `.github/workflows/nix.yml`, `.github/workflows/reusable-commitlint.yml`, `.github/workflows/reusable-checks.yml`.
- `.mergify.yml` and the org Mergify policy it extends in `systemfsoftware/.github`.
- Queue draft PR #1263 check-runs and commits: plan-only skipped, commitlint failed on merge commit `Merge of PR 1261`, changeset and per-change gate succeeded.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Gate jobs by head ref inside the workflows; keep the `pull_request` trigger.** GitHub cannot filter `pull_request` by head branch in `on:`, and Mergify queue drafts arrive as `pull_request` events on `mergify/merge-queue/*`. Add job-level `if` guards using `startsWith(github.head_ref, 'mergify/merge-queue/')` for draft-only jobs and `github.event_name != 'pull_request' || startsWith(github.head_ref, 'mergify/merge-queue/')` for jobs that also run on `main` or dispatch. Ordinary PR workflow runs remain but every job is skipped and no runner is allocated.
- KTD2. **Run `ci.yml` in per-change mode everywhere it runs.** Set `profile: per-change`, `record: test-timings-per-change`, the `test-timings.ts` planner command and the three-lane JSON (static, gritlint, layers) unconditionally. Give `conflicts`, `abort-on-conflict` and `plan-only` draft-only conditions; flip `plan-only` from non-draft to draft; give `checks` the non-PR-or-draft condition. Leave `nix.yml` unchanged because its job already runs on `main` and drafts only.
- KTD3. **Move queue-entry metadata checks to draft merge conditions.** Gate `commitlint.yml` and `changeset-check.yml` jobs to queue drafts and pass the commitlint option from KTD4. In both `.mergify.yml` queue rules, remove all repository CI checks from `queue_conditions` (keep the review-gate/owner-approval clause and subtree/title guards) and add the checks in R5 to `merge_conditions` beside the existing gate, Nix compare and abort conditions. Keep `queue_conditions` and `merge_conditions` different so Mergify tests in the draft.
- KTD4. **Make commitlint ignore synthetic merge commits on drafts through an additive reusable input.** Add an optional boolean input to `reusable-commitlint.yml` defaulting to false. False keeps the existing `--from/--to` command unchanged for pinned callers. True lints only non-merge commits in `BASE..HEAD`, preserving the `commitlint / lint PR commits` job name, failure reasons and check name; this repository passes true from `commitlint.yml`.
- KTD5. **Delete the now-unreachable PR-local path.** Remove `.github/ci/pr-tests.ts`, `.github/ci/no-tests-before-merge.ts` and `.github/ci/no-tests-before-merge.test.ts`, and remove the `affected` lane and `profile == local` branch from `.github/actions/checks-lane/action.yml`. Keep the `reusable-checks.yml` `local` profile support for external consumers.

### High-Level Technical Design

```mermaid
flowchart TB
  PR["Ordinary pull request"] -->|"all job guards false"| SKIP["Workflows record skipped jobs; no runner"]
  PR -->|"review gate / owner approval"| QUEUE["Mergify queue rules: queue_conditions without CI checks"]
  QUEUE --> DRAFT["Queue draft pull request: head mergify/merge-queue/*"]
  DRAFT --> CI["ci.yml: checks per-change, conflicts, abort, plan-only"]
  DRAFT --> LINT["commitlint.yml: non-merge commits"]
  DRAFT --> CS["changeset-check.yml"]
  DRAFT --> NIX["nix.yml: outputs match across systems"]
  CI --> MERGE["merge_conditions: gate, nix, abort, plan-only, commitlint, changeset"]
  LINT --> MERGE
  CS --> MERGE
  NIX --> MERGE
  MERGE -->|"all pass"| LAND["Merge to main"]
  MAIN["Push to main"] --> CI
  MAIN --> NIX
```

### Risks

- **Synthetic merge commits break commitlint on drafts.** Evidence: draft #1263. Mitigated by KTD4; verify the source-commit failure case remains red.
- **Required check names drift.** Mergify matches exact names; R5 keeps them, and each workflow job name stays unchanged. Verify on the first probe draft.
- **Dependabot auto-approval depends on org policy.** The org `pull_request_rules` rule requires `#check-success >= 1`; a PR with only skipped repository checks may not satisfy it. This is outside the repository; record as follow-up if a probe shows Dependabot stuck.
- **Manual dispatch becomes longer.** A dispatch on a branch now runs the per-change profile instead of the local profile; that is the intended R3 behavior.

---

## Implementation Units

### U1. Add optional merge-commit filtering to reusable commitlint

- **Goal:** Queue-draft commitlint checks only the queued source commits while existing callers keep current behavior.
- **Requirements:** R6, R7
- **Dependencies:** none
- **Files:** `.github/workflows/reusable-commitlint.yml`
- **Approach:** Add an optional boolean `workflow_call` input defaulting to false. When false, keep the existing `commitlint --from "$BASE" --to "$HEAD"` step unchanged. When true, enumerate non-merge commits in `BASE..HEAD` and lint each commit's message, failing on any invalid source commit. Keep the job name `lint PR commits`, the timeout, install steps and failure-summary reason `commit-message-invalid`.
- **Patterns to follow:** the existing `workflow_call` input table and failure-summary step in `reusable-commitlint.yml`; keep every input additive and backward compatible per `.github/AGENTS.md`.
- **Test expectation:** none -- no unit-test seam; the default path is unchanged and both draft-commit cases are proven on live queue drafts in the Verification Contract.
- **Verification:** a draft whose source commits are conventional and whose head is Mergify's merge commit passes; a branch with a planted non-conventional source commit fails with `commit-message-invalid`; a consumer call without the new input behaves exactly as before.

### U2. Gate repository CI jobs to drafts and main, moving metadata checks

- **Goal:** Ordinary PRs execute no repository CI job; queue drafts and `main` run the existing validation with stable check names.
- **Requirements:** R1, R2, R3, R4, R5, R6
- **Dependencies:** U1
- **Files:** `.github/workflows/ci.yml`, `.github/workflows/commitlint.yml`, `.github/workflows/changeset-check.yml`
- **Approach:**
  1. In `ci.yml`, apply KTD1/KTD2 guards: `checks` runs when the event is not an ordinary pull request; `conflicts`, `abort-on-conflict` and `plan-only` run only on queue drafts, with `plan-only`'s condition flipped from non-draft to draft. Replace every `profile`/`record`/`timings`/`lanes` `main || draft` ternary with the per-change values, remove the `affected` lane from the lanes JSON and update job comments.
  2. In `commitlint.yml`, gate the job to queue drafts and pass the true value of U1's input; keep the check name.
  3. In `changeset-check.yml`, gate the job to queue drafts; keep the existing trigger types and external reusable pin.
  4. Leave `nix.yml` unchanged; its job already runs only on `main` and drafts.
- **Patterns to follow:** `nix.yml`'s `if: github.event_name == 'push' || startsWith(github.head_ref, 'mergify/merge-queue/')` job guard; `ci.yml`'s existing reusable inputs and `gate-name`.
- **Test expectation:** none -- workflow configuration has no unit-test seam; the probe PR and queue-draft checks in the Verification Contract are the proof.
- **Verification:** an ordinary PR run shows every job skipped; a queue draft shows the per-change gate, static/gritlint/layers lanes, conflict watcher, plan-only, commitlint and changeset; a `main` push still runs the per-change suite.

### U3. Move Mergify merge conditions to the queue draft

- **Goal:** A PR enters a queue on review/manual gates alone; the draft must pass every validation before merge.
- **Requirements:** R4, R5
- **Dependencies:** U2
- **Files:** `.mergify.yml`
- **Approach:** In both the `subtree` and `default` queue rules, remove the `static checks`, `not a plan-only pull request`, `commitlint` and `changeset` entries from `queue_conditions`. Keep the review-gate/owner-approval clause and the subtree/title guards. Add the six checks from R5 to `merge_conditions`, preserving exact names and the `or` `check-success`/`check-skipped` branches for commitlint and changeset. Keep the existing gate, Nix-compare and abort conditions and keep `queue_conditions` different from `merge_conditions`.
- **Patterns to follow:** the two existing queue rules' structure and exact check-name strings in `.mergify.yml`; do not invent new check names or remove `check-skipped` handling.
- **Test expectation:** none -- policy configuration; proven by queueing the probe PR and observing every merge condition on its draft.
- **Verification:** the probe PR enters the queue with no repository CI checks on the PR; the draft lists every R5 condition and merges only when all pass.

### U4. Delete PR-only local CI machinery

- **Goal:** Remove the unreachable `local` profile and `affected` lane code so no stale path remains.
- **Requirements:** R3, R8
- **Dependencies:** U2
- **Files:** delete `.github/ci/pr-tests.ts`, `.github/ci/no-tests-before-merge.ts`, `.github/ci/no-tests-before-merge.test.ts`; modify `.github/actions/checks-lane/action.yml`
- **Approach:** Remove all `affected` lane steps and its lane environment block, remove the `profile == local` conformance-profile branch from the `test` lane, and update the action's `lane` input description to drop `affected`. Leave `reusable-checks.yml`'s `profile` input and consumer behavior untouched.
- **Patterns to follow:** the existing phase dispatch in `checks-lane/action.yml`; keep the plan lane's `scripts/tools` Deno test command unchanged.
- **Test expectation:** none -- dead-code removal; verify no surviving references and run the repository's local gate.
- **Verification:** no tracked reference outside historical plan docs points to `pr-tests`, `no-tests-before-merge` or the `affected` lane; `pnpm check:local` exits 0.

### U5. Update CI runbook and delivery doctrine

- **Goal:** Documentation matches the new review-only PR and draft-validation behavior.
- **Requirements:** R9
- **Dependencies:** U2, U3, U4
- **Files:** `.github/AGENTS.md`, `AGENTS.md`
- **Approach:**
  1. In `.github/AGENTS.md`, replace the "Mergify queue draft runs the full suite; an ordinary pull request stays fast" bullet with the new behavior: ordinary PR runs no repository CI; drafts run per-change `ci.yml`, Nix compare, plan-only, commitlint over non-merge commits, changeset and conflict watcher; `main` keeps the full suite; local/affected paths are gone. Update the "Mergify is the only merge queue" bullet: `queue_conditions` carry review/subtree/title gates only, `merge_conditions` carry the full validation set, and the two must stay different. Mention the additive commitlint input where reusable inputs are documented. Remove the stale `storybook-gherkin-browser.yml` reference while editing the draft bullet because that workflow is absent.
  2. In `AGENTS.md`, update REPO-D1 and the verification commands: `pnpm check:local` is the local gate; PRs carry review-only status; keep the concrete watch command and point it at the Mergify queue draft (`gh pr checks <draft> --watch --fail-fast`) rather than dropping the watch from the Must-Hold rule.
- **Patterns to follow:** the existing bullet style and the Surface Classes commit separation; do not document YAML recipes or numeric internals.
- **Test expectation:** none -- documentation.
- **Verification:** no stale claim of PR CI or `affected`/`local` profile remains; the documented check names match `.mergify.yml` and the workflows.

---

## Verification Contract

| Gate                               | What it proves                                                                           | How to observe                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:local`                 | Formatting, repo rules and package checks still pass after the edits                     | Exit 0 after the last edit                                                                                                                                                                                                                                                                                                                                           |
| Evaluator red-before / green-after | Surface Classes: the Evaluator change shows its gates still catch defects in both states | Before edits, record the current ordinary PR running repository CI jobs and draft #1263's red commitlint and skipped plan-only check. After edits, observe an ordinary PR's workflow jobs all skipped, a planted non-conventional source commit fail commitlint on a draft, a plan-only PR fail plan-only on its draft, and a valid draft pass every merge condition |
| Ordinary probe PR                  | R1: no repository CI job runs on PRs                                                     | On the PR's head, `gh run list --branch <branch>` shows CI, Commitlint, Changeset Check and Nix runs with only skipped jobs; `gh pr checks` shows no successful repository CI check                                                                                                                                                                                  |
| Queue draft checks                 | R2–R6: every validation still runs and gates the merge                                   | On the Mergify draft PR (`gh pr view <draft>` / `gh pr checks <draft>`), the R5 check names are present and green; a planted non-conventional source commit makes commitlint fail; a plan-only PR's draft makes plan-only fail                                                                                                                                       |
| Mergify config inspection          | R4–R5: queue and merge conditions are distinct and complete                              | Inspect `.mergify.yml` for both `subtree` and `default`; confirm all names match the draft check-runs                                                                                                                                                                                                                                                                |
| Reusable default-path check        | R7: pinned consumers unchanged                                                           | Diff `reusable-commitlint.yml` and confirm the new input defaults to false and the existing command path is unchanged                                                                                                                                                                                                                                                |
| Reference scan                     | R8–R9: dead paths and stale prose gone                                                   | `git grep` for `pr-tests`, `no-tests-before-merge`, `affected` lane and "ordinary pull request stays fast" returns only historical plan files                                                                                                                                                                                                                        |

---

## Definition of Done

- R1–R9 are true on the probe PR and its queue draft.
- Both `.mergify.yml` queue rules drop every repository CI check from `queue_conditions` and require the full R5 set in `merge_conditions` with unchanged check names.
- Ordinary PR workflow runs consume no runner; a queue draft runs the full per-change suite, Nix compare, conflict watcher, plan-only, commitlint and changeset.
- `.github/ci/pr-tests.ts`, `.github/ci/no-tests-before-merge.ts` and `.github/ci/no-tests-before-merge.test.ts` are deleted; the `affected` lane and `profile == local` branch are gone from `checks-lane/action.yml`.
- `pnpm check:local` exits 0 after the last edit.
- `.github/` evaluator changes are committed apart from the `AGENTS.md` doctrine edits.
- No abandoned probe branches, scratch files or temporary workflow edits remain in the tree.
