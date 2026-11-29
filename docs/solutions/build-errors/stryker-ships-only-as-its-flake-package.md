---
problem_type: build_error
---

# Stryker Ships Only As Its Flake Package

## Symptom

Any change that re-resolved the pnpm catalogs (a catalog edit, a lockfile regeneration) moved the
`stryker:` catalog's `latest` entries from `@systemfsoftware/stryker-js` 17.0.2 to 22.0.0. Then:

- `pnpm --filter @systemfsoftware/trace-spec run mutation` failed with `sh: 1: stryker: not found`, so
  the static lane's "stryker refuses a mutation run outside CI" step saw no `refused` event;
- the mutation planner's contract test failed: the lockfile resolved 22.0.0, the import map pinned
  17.0.2.

The same drift struck again from the other side. A routine `flake.lock` bump of `stryker-js-effect`
moved the flake to `@systemfsoftware/stryker-js` 23.2.2 and `@systemfsoftware/stryker-js-cli-contract`
3.1.1, while the versions hand-typed into `deno.jsonc` stayed at 22.0.0 and 2.0.0. The contract test
comparing the pins with the tree failed, and with it the required "plan · test jobs from recorded
timings" job — on every pull request, before any test matrix existed. This was the second time, after
17 to 22.

## Cause

From stryker-js-effect #384 on, Stryker is one flake package
(`github:systemfsoftware/stryker-js-effect#stryker`): one executable, plus a `node_modules` tree with
the CLI and its plugins. Its npm release declares no `bin`, because a package with a `bin` linked from
the read-only store fails pnpm's install with `ERR_PNPM_CMD_SHIM_CHMOD`. A registry install of 22.0.0
gives the library and no CLI. The workspace kept running only while its lockfile still held 17.0.2.

The mutation planner (`test-timings plan --task mutation`, since deleted) needed Stryker's plan schema
and config reader, and Deno could not import them from the flake tree, so it pinned the npm packages
by hand. That pin was a second copy of the version the flake already carried, and nothing moved it when
the flake moved.

## Fix

The workspace takes Stryker from the flake, the way `reusable-mutation.yml` already did for consumers:

- `flake.nix` has the `stryker-js-effect` input, tracking main, and re-exports `packages.stryker`. The
  dev shell puts it on PATH, and its shellHook links the tree's `node_modules` at `.stryker`. CI lanes
  do the same through the `stryker-from-flake` action.
- The packages that type their Stryker configs install `@systemfsoftware/stryker-js` as a `link:` into
  that tree. Configs name plugins by bare name, which resolves beside the CLI, so the catalog keeps no
  Stryker package.
- `scripts/` imports no Stryker or `effect` module and names no Stryker version. The mutation planner
  that did — its config probe, plan decoder, config reader and contract test — is deleted, and
  `deno.jsonc` carries no Stryker, contract, `effect` or platform-node specifier and no override. A
  config Stryker cannot run fails in the Mutation workflow, as Stryker reports it. Consumers pin
  Stryker by git SHA: this repository through `flake.lock`, callers of `reusable-mutation.yml` through
  its `stryker` input.

Measured: `pnpm install --frozen-lockfile` succeeds in a clone without `.stryker`, which leaves a
dangling link. The pnpm store, `test-timings`, and the stryker-config, trace-spec and differential-spec
tarballs build from a clean clone.

## Learned

- When a producer stops publishing a binary, every consumer that resolves it at `latest` breaks on its
  next re-resolution, not when the producer releases. Look for `latest` specifiers on packages whose
  delivery changed.
- A version copied for a second delivery channel drifts on the next bump of the first. The planner's
  hand-typed pins drifted twice (17 to 22, then 22 to 23) while the flake moved on, and each drift
  turned a routine bump into a required-gate failure.
- The cure for a copied version or behaviour is to delete the copy, not to test it. A test that
  compares the copy with the original does not stop the drift; it schedules the failure.
- Deno applies its own minimum dependency age. A same-day release of our own package needs
  `deno cache --min-dep-age=0` once to enter `deno.lock`; `--frozen` runs then read the lock.
