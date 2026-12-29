---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

Remove `tests-dir-helpers-in-fixtures`, `in-source-test-prop-only` and `unit-test-home`. Add `no-test-folder-in-library`: a file under a `tests/` or `__fixtures__/` folder outside the application folders named by the required `applications` option is refused. `test-suffix-outside-src` and `tests-import-public-api` require the `applications` option and judge only those application folders, so both leave `configs.recommended`. `no-test-file-in-src` accepts a plain unit test `<stem>.test.ts` inside a sanctioned test directory. `prop-fixture-schema-origin` refuses a schema declared in a test file or imported by a test from a test path. Rule messages that sent a test to `tests/` now name an application folder.
