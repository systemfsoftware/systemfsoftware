---
"@systemfsoftware/oxlint-plugin-effect-platform": major
"@systemfsoftware/oxlint-config-recommended": major
---

Add `no-undeclared-defect`, `no-forced-answer` and `no-lost-cause`. `no-undeclared-defect` refuses `Effect.die`, `Effect.orDie` and their siblings in Effect modules, and `throw` in a function that is or returns an Effect; the one defect path is `Failure.die` with a declared `Failure.Defect` class. `no-forced-answer` refuses `getOrThrow` and synchronous Schema codecs, naming the match/effect channel, `Formatter.formatJson`, or the effect codec replacement. `no-lost-cause` refuses catch, mapError and tapError callbacks that ignore their caught error, catches that answer with a constant, and `Effect.ignore`, `Effect.orElseSucceed` or unreported `Effect.option`; `catchTag` on one named error stays allowed. All three are on at error in the recommended preset and skip test files, fixtures and stories.

`no-logging-in-catch` now also covers `tapError`, `tapCause` and `onError` and tells call sites to let the error travel so the top `ErrorReporter` writes it once.

`no-die-on-service-option` is removed: `no-undeclared-defect` covers the same defect path in every module.
