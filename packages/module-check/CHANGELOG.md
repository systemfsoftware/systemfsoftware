# @systemfsoftware/module-check

## 0.1.0-beta.1

### Minor Changes

- First release. `module-check --project .` reads the TypeScript files of one package and refuses a file that holds more than one boundary: a `Workflow.make` decision, a `Machine.make` machine (or a durable `Workflow.make` from `effect/workflow`), a `Context.Service` or `Machine.Service` service, a `Layer` or `X.layer` layer, or a `drizzle-orm` table. Service and its layer count as two boundaries. It takes the file list, `paths` and `customConditions` from the package's `tsc --showConfig` and follows `references`, so it checks what the type check sees. It follows a name through local and workspace imports and re-exports, fails closed on a hop it cannot read, writes no file, and reports only files of the package it was run on. Each finding names the file, line, column, what was found and the split to make.
