---
title: Configuration gets no test and no gate
applies_when:
  - adding a test asserting a config value, default, port, URL, timeout or version pin
  - planning or adding a CI job, lint rule, check or deploy preflight asserting workflow shape, rulesets, required checks or allowlists
  - adding a check for environment variable or secret-store presence, or mirroring config source files
tags: [testing, configuration, gates, ci, preflight, secrets, workflows]
---

Never add a test that asserts configuration values or defaults, environment or secret-store presence, or configuration key
lists, and never mirror or restate configuration files inside a behaviour test (`SF-TST-4`). A missing or invalid setting fails
at deploy on its own.

Behavioural tests may inject configuration values as inputs and assert observable consumer outcomes, such as which sessions
are admitted or refused under those inputs, without restating the configuration source.

Lint rules, CI jobs, deploy preflights and grader-integrity locks are governed by `GRADERS.md`; this testing pack bans tests
only and never bans those gates.

```typescript
// WRONG: testing config defaults or env presence
expect(process.env.DATABASE_URL).toBeDefined()
// RIGHT: supplying settings to test observable consumer behaviour
const layer = CheckoutConfig.layer({ maxRetries: 1 })
```
