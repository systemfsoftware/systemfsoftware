---
title: vitest-config refuses an agent's out-of-scope test runs outside CI - Plan
type: feat
date: 2026-12-03
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# vitest-config refuses an agent's out-of-scope test runs outside CI - Plan

## Goal Capsule

- **Objective:** a monorepo that builds its Vitest configs with `@systemfsoftware/vitest-config` refuses three kinds of run when a coding agent starts them outside CI:
  - the tests of a package with no change against `origin/main`;
  - a suite marked CI-only (microVM, end-to-end);
  - a root script that runs the whole gate.

  CI runs everything as before.
- **Means:** the package's existing `defineConfig` adds an agent-scope `globalSetup` to every block that runs tests, beside the guard setup files it already adds. It also accepts a `tier` per block and ships an `agent-scope` bin.
- **Authority:**
  - Constitution `SF-WRK-4`: no full suites, end-to-end tests or microVM runs on shared hosts; CI runs them.
  - Then this repository's `AGENTS.md`, `CODING_STANDARDS.md` and `REVIEW.md`.
- **Execution profile:** one PR, one package (`packages/toolchain/vitest-config`), and a minor changeset.
- **Who finishes:** an omp-acp lane implements and pushes. The lead reviews and queues.

---

## Product Contract

### Requirements

- **R1. Who counts as an agent.** An agent run is one where `AGENT` or `CLAUDECODE` is non-empty and `GITHUB_ACTIONS` is not `true`. Other runs are never refused.
- **R2. Unchanged packages.** For an agent run, a block of tier `unit` (the default) refuses before any test runs when its package has no change against `origin/main`. Changes count as:
  - committed changes since the merge-base;
  - edited files;
  - untracked files.
- **R3. CI-only suites.** For an agent run, a block of tier `ci-only` always refuses.
- **R4. Fail closed.** When the merge-base cannot be computed, an agent run refuses.
- **R5. Next step.** Every refusal states what was refused and why, and gives the next command: either `pnpm --filter <package> test` for a changed package, or "push and let CI run it", or `git fetch origin main`.
- **R6. Fixtures survive.** A config's own `globalSetup` entries still run after the guard. A caller cannot remove the guard's entry: `defineConfig` prepends it to whatever the config lists.
- **R7. Root gates.** `agent-scope refuse-gate <name>` exits 1 with R5's message for an agent run, and 0 otherwise. A root `package.json` script puts it before `turbo`.
- **R8. Coverage.** `agent-scope coverage` lists the workspace's packages (`pnpm ls -r --json --depth -1`). It exits 1 naming each package whose `test` script runs `vitest` and whose Vitest config does not import `defineConfig` from this package.
- **R9. No regression.** The existing `defineConfig` behaviour is unchanged for every config: setup files, provide and the exemption table.

### Scope Boundaries

- No change to `@systemfsoftware/vitest` or the oxlint presets. Consumers add their own lint ban.
- No change to Vitest's run-count or timeout defaults.

---

## Planning Contract

### Key Technical Decisions

- **KTD1. Inject where the guard setup already goes.**
  - `defineConfig` already adds the fork's guard setup files to the root when a config declares no projects, otherwise to each inline project.
  - The agent-scope `globalSetup` follows the same rule.
  - An exempt project (from the exemption table) still gets agent scope, because scope is about the host, not the runner.
- **KTD2. Pure verdict, injected git.**
  - The verdict is a pure function of `{ isAgent, tier, packageDir, changed: Known(paths) | Unknown(cause) }`.
  - The globalSetup is a thin shell that reads the environment and git and throws the refusal.
  - Tests drive the pure function, and drive the shell with a fake git.
- **KTD3. Tier per block.** `tier` is read from the root `test` block or from an inline project's `test` block. It is removed before the config reaches Vitest, so Vitest never sees an unknown key.

### Implementation Units

#### U1. Agent scope in `@systemfsoftware/vitest-config`

- **Files:**
  - `packages/toolchain/vitest-config/lib/agent-scope.js` (pure verdict and messages);
  - `lib/agent-scope-global-setup.js` (the shell);
  - `lib/agent-scope-cli.js` (the bin);
  - `lib/base.js` (injection and `tier`);
  - `lib/base.d.ts` (types);
  - `package.json` (`bin`, and `exports` for the globalSetup, through the package's own export rule, `REPO-S4`);
  - `tests/`;
  - `README.md`;
  - `.changeset/` (`pnpm change --bump minor`).
- **Test scenarios:** no IO, git faked. Each names its failure:
  - an agent's unchanged `unit` block allowed (guard bypassed);
  - a changed one refused (local checks broken);
  - a `ci-only` block allowed for an agent (`SF-WRK-4` bypassed);
  - `Unknown` allowed (fail-open);
  - `GITHUB_ACTIONS=true` refused (CI broken);
  - a config's own `globalSetup` dropped (R6);
  - an inline project with `extends: true` resolved without the guard;
  - `tier` leaking into the resolved config.
- **Verification:**
  - The package's `test`, `typecheck`, `lint` and `attw` pass.
  - The existing `tests/define-config.test.ts` passes unchanged (R9).
  - The release workflow publishes the minor version.
