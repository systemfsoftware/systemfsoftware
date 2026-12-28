---
"@systemfsoftware/effect-machine": major
"@systemfsoftware/oxlint-plugin-dmmf-workflow": major
"@systemfsoftware/oxlint-config-dmmf": major
"@systemfsoftware/oxlint-config-recommended": major
---

The strict workflow rules that earlier 9.0 betas removed are back, now for `@systemfsoftware/effect-machine`.

- `Workflow.make` takes a command that is a schema class with fields and a `static readonly [Workflow.InstrumentationBrand]` map. A plain struct, a union or a class without the map no longer compiles. Write `{} as const` when there is nothing to trace. An attribute key must be lowercase and dotted, such as `app.order.id`.
- `make-file-location`, `workflow-file-make-presence`, `workflow-file-export-topology`, `damp-workflow-stem` and `decision-code-imports` return: one decision per `<stem>.workflow.ts`, named after its one export, importing decision code only. The presets apply them to `src/` and test files.
- `make-body-purity` again allows one guard and then refuses `if`, `? :`, `&&`, `||`, loops and `switch` in a decision; use an exhaustive `Match`.
- `oxlint-config-dmmf` and `oxlint-config-recommended` again set `complexity` to 1 in `*.workflow.ts` and 2 elsewhere under `src/`, and no longer turn off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.
