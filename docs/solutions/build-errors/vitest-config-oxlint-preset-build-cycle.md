---
title: The oxlint preset family and vitest-config form a turbo build cycle
date: "2026-12-03"
category: build-errors
module: systemfsoftware
problem_type: build_issue
component: tooling
symptoms:
  - "`pnpm check:static` fails with `Cyclic dependency detected` naming `@systemfsoftware/vitest-config#build` and the oxlint preset packages"
  - "`turbo run build` fails before any package builds"
root_cause: config_error
resolution_type: config_change
severity: medium
tags:
  - turbo
  - build-cycle
  - oxlint
  - vitest-config
related_components:
  - packages/toolchain/vitest-config
  - packages/oxlint-presets/oxlint-config-recommended
  - packages/oxlint-presets/oxlint-config-dmmf
  - packages/oxlint-presets/oxlint-config-cell-architecture
---

## What happened

`@systemfsoftware/vitest-config` gained a `workspace:^` devDependency on
`@systemfsoftware/oxlint-config-recommended` so its `oxlint.config.ts` could `extends: [recommended]`. That
closed a turbo build cycle: `@systemfsoftware/vitest-config` is a devDependency of about 25 tooling packages
(the oxlint preset and plugin family, `tsdown-config`, the sim, gherkin, schema and runner packages) because
each `vitest.config.ts` imports `sourceResolveConditions` from it. The oxlint preset packages in turn depend
on `@systemfsoftware/vitest-config`, so `@systemfsoftware/vitest-config#build` depended on the preset's build
and the preset's build depended on `@systemfsoftware/vitest-config#build`.

## Cause

A package the lint toolchain depends on tried to depend back on the lint toolchain. The edge that closes the
cycle is `sourceResolveConditions`, imported by the preset packages' `vitest.config.ts` only to resolve the
`@systemfsoftware/source` export condition in their own tests.

## Resolution

`@systemfsoftware/vitest-config` lints with oxlint's own `categories: { correctness: 'error' }` instead of the
shared preset, so it no longer devDepends on the preset and the cycle is gone. This is a deliberate deviation
from `AGENTS.md` Stack & Conventions ("production code must use the `all` preset") for this one package; the
rules the shared preset would add (cell-architecture, dmmf, effect-platform, test-discipline) do not run on it.

## Follow-up

The narrower fix, if the shared preset is wanted back on this package, is to break the cycle on the other
edge: drop `@systemfsoftware/vitest-config` from every dependent's devDependencies and inline the
`sourceResolveConditions` object into each `vitest.config.ts`. That is a repo-wide refactor of about 25
packages' tooling configs, so it is a separate change with its own review.
