---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

New rule `no-throw-in-property`, on in the recommended set. It reports `getOrThrow`, `getOrThrowWith` and `throw` in the code a property runs: an `it.prop` or `it.effect.prop` callback in any file, and every function in a `*.property.test.*` file. A property should answer false when its law does not hold, and a throw reports a crash instead.

To move a test over, replace `isDone(Result.getOrThrow(decide(input)))` with `Result.match(decide(input), { onFailure: () => false, onSuccess: isDone })`. A fixture built once as the file loads may still throw.
