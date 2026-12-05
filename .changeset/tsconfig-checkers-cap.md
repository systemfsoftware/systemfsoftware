---
"@systemfsoftware/tsconfig": minor
---

Every base preset (`bundler/*` and `tsc/*/*`) sets `"checkers": 2`, so a typecheck runs at most two type-checker threads whether it uses `tsc` 7, `effect-tsgo tsc` or `effect-tsgo tsrs`. A consumer no longer needs a `--checkers` flag or a wrapper script to bound a typecheck's memory: on a 870-file package, `tsrs --noEmit` peaked at 589 MB with `"checkers": 2` in tsconfig, the same as with `--checkers 2` on the command line (592 MB), against 720 MB with eight checkers. A project that wants more threads sets `checkers` in its own `compilerOptions`.
