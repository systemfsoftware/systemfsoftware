---
"@systemfsoftware/oxlint-plugin-test-discipline": patch
---

Point the published `no-inline-suppression` bin at `./dist/no-inline-suppression.mjs` and add repeatable `--exclude <prefix>` filtering with exit code 2 on unknown flags, missing `--exclude` arguments, or an empty file set after exclusions.
