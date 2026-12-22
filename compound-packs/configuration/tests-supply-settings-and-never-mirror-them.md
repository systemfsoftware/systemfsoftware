---
title: A test supplies settings through context and observes the application, never writing the environment
applies_when:
  - providing settings to a test
  - testing <Feature>Config.layer or a Config declared in src/config.ts
  - a test sets, deletes or stubs an environment variable or a binding
tags: [config, testing, config-provider, change-detector]
---

A test of code that reads settings provides `<Feature>Config` directly (`Layer.succeed` or `Effect.provideService`) with the values its scenario needs. Never assign, delete or stub `process.env` or a binding object in a test.

Never test configuration itself (pack: testing, configuration-gets-no-test-and-no-gate.md). A unit test of `<Feature>Config.layer` exists only for logic the layer computes (the Enabled | Disabled branch, a value derived from several variables); it sits beside the module (pack: testing, tests-use-the-narrowest-honest-seam.md) and builds no Feature. A refused domain value is tested through the code that uses it, never on its schema.

```typescript
// WRONG
process.env.SMTP_HOST = 'localhost'
// RIGHT: code that reads settings gets them directly
sendReceipt(receipt).pipe(Effect.provideService(MailerConfig, { smtpHost: 'localhost', from }))
```
