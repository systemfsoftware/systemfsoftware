---
"@systemfsoftware/oxlint-plugin-dmmf-workflow": major
"@systemfsoftware/oxlint-plugin-cell-architecture": major
"@systemfsoftware/oxlint-config-dmmf": major
"@systemfsoftware/oxlint-config-cell-architecture": major
"@systemfsoftware/oxlint-config-recommended": major
---

No rule here decides by a role in the filename any more. A schema or a `Workflow.make` decision may live in any module.

- The decision rules now recognise `Workflow` from `@systemfsoftware/effect-machine`, and no longer recognise it from `@systemfsoftware/effect-cell-types`. Code still on `effect-cell-types` should stay on the previous major.
- `make-body-purity` lets a decision construct a type from a relative import with `new X(...)` or `X.make(...)`, and reports any other use of that import. Calling a function imported from a `*.schema.ts` file used to pass and is now reported.
- Removed from `oxlint-plugin-dmmf-workflow`: `make-file-location`, `workflow-file-export-topology`, `workflow-file-make-presence`, `damp-workflow-stem`, `decision-code-imports`, and the complexity limit for `*.workflow.ts`.
- Removed from `oxlint-plugin-cell-architecture`: `cell-file-exports-cell-only`, `handle-definition-stays-private`, `handle-exports-guard`, `kind-file-construction`, `kind-file-declares-no-service`, `kind-file-holds-no-module-state`, `kind-record-minted-by-kind`, `kind-typeid-by-symbol-for` and `sandwich-shell-is-straight-line`.
- `oxlint-config-dmmf` turns off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.

Delete any setting or disable comment that names a removed rule.
