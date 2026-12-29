---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

Remove `tests-dir-helpers-in-fixtures`, `in-source-test-prop-only` and `unit-test-home`. Add `no-test-folder-in-library`: a file under a `tests/`, `test/` or `__fixtures__/` folder outside the application folders named by the required `applications` option is refused, judged from the path relative to the working directory; `test/` under `src/` stays legal. `no-test-file-in-src` accepts a plain unit test `<stem>.test.ts` inside a sanctioned test directory. `prop-fixture-schema-origin` judges each element of an `it.prop` `of` draw, refusing an element built in the call, declared in the test file, or imported from a test path, while accepting a schema imported from package source or straight from a package. Rule messages that sent a test to `tests/` now name an application folder.
