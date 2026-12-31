# @systemfsoftware/effect-machine

## 1.0.0-beta.4

### Minor Changes

- The package exports every type its public API names: refusal and guard types, option and state types, and helpers such as DefectClass and WorkflowTypeId, so consumers can name them in declarations and compiler messages.

## 1.0.0-beta.3

### Major Changes

- `Workflow.make` no longer asks decision outcome classes to share a family symbol (`UnsharedTypeId` and its shared-symbol-key check are removed), so `Schema.TaggedClass` or `Schema.TaggedStruct` variants compile without any `Symbol.for` family field. Instead, when `error` is `Schema.Never`, a decision with exactly two outcomes must give both outcomes fields of their own: two fieldless outcomes fail with `TwoEmptyOutcomes` (write a function that returns a boolean), and one fieldless outcome beside a filled one fails with `OneEmptyOutcome` (return an `Option`, or move the refusal to a typed error). Only fields declared on the variant count (`_tag`, the nominal class `brand` key and symbol-keyed fields are ignored); event lists (`Schema.Array`) remain lists of events and are not judged by the exclusive-choice law. Typed-error workflows, three-or-more-outcome decisions and decisions whose variants all carry fields are unchanged.

## 1.0.0-beta.2

### Minor Changes

- Add `Failure` for failures that travel as typed errors and invariants that die as fatal defects: declare a defect with `Failure.Defect`, raise it with `Failure.die`, wrap a port failure with its cause through `Failure.wrap`, and let acceptable work report once at Warn with its step name through `Failure.bestEffort('operation')(effect)` or `Failure.bestEffortOr('operation', fallback)(effect)`.

## 1.0.0-beta.1

### Patch Changes

- Rebuilt against the updated shared TypeScript configuration inputs. No published API changes.

## 1.0.0-beta.0

### Major Changes

- The strict workflow rules that earlier 9.0 betas removed are back, now for `@systemfsoftware/effect-machine`.

  - `Workflow.make` takes a command that is a schema class with fields. A plain struct or a union no longer compiles. When a command declares `Workflow.InstrumentationBrand`, each attribute key must be lowercase and dotted, such as `app.order.id`.
  - `make-file-location`, `workflow-file-make-presence`, `workflow-file-export-topology`, `damp-workflow-stem` and `decision-code-imports` return: one decision per `<stem>.workflow.ts`, named after its one export, importing decision code only. The presets apply them to `src/` and test files.
  - `make-body-purity` again allows one guard and then refuses `if`, `? :`, `&&`, `||`, loops and `switch` in a decision; use an exhaustive `Match`.
  - `oxlint-config-dmmf` and `oxlint-config-recommended` again set `complexity` to 1 in `*.workflow.ts` and 2 elsewhere under `src/`, and no longer turn off `schema-declaration-location`, `schema-file-exports-schemas-only` and `schema-file-imports-pure-modules-only`.

## 0.1.0-beta.3

### Minor Changes

- The module check now accepts a decision's `decide` as the `subject` of a property in a test file: `it.prop(name, { of, subject: decision.decide }, predicate)`. It used to refuse this, so a decision in a checked package could be tested by examples but not by properties. Every other use of `decide` as a value is still refused, in test files and in production code.

## 0.1.0-beta.2

### Minor Changes

- The package now carries the module check. `moduleCheck()` from `@systemfsoftware/effect-machine/module-check/vite` stops a Vite, Vitest or tsdown run while a file has to divide or to join another, `module-check --project .` is the same check as a command, and `checkPackage` from `@systemfsoftware/effect-machine/module-check` is the same check as a function. To use any of them, add `oxc-parser` to your development dependencies. Nothing changes for a program that imports only `@systemfsoftware/effect-machine`.

## 0.1.0-beta.1

### Minor Changes

- `Workflow.make` now requires a `name`, and `Workflow.decide(workflow, command)` runs the pure decision inside an Effect while recording `workflow.<name>.command_tag`, `.member_tags`, `.outcome` and `.result_class`, plus each class-declared labelled field under its own attribute key. A list answer records `list:<length>` as its outcome, and `Workflow.make` refuses labels on its event classes, at compile time or when it runs. An outcome takes its labels from the class in `decision` or `error` that shares its `_tag`, and `Workflow.make` throws for a class it cannot read (`Schema.declare`, `Schema.suspend`, or a class rebuilt by `.annotate` or `.check`) and for two classes that share a `_tag` in one schema. Repeated runs of the same decision name in one operation use ordinal keys through `.8` and write no labelled fields, with later runs counted in `workflow.<name>.omitted`. `Machine.work` records through the same path.

## 0.1.0-beta.0

### Minor Changes

- First release. `Machine` runs Effect programs that wait on outside work, signals or deadlines: `Machine.Service` methods run only inside a machine, `Machine.work` does bounded work and decodes its answer, `Machine.wait` waits for signals or a deadline, and `Machine.make` builds the complete machine passed to `Machine.run`. Every state, handler case, deadline, transition, input and service is checked by the compiler. `Workflow` makes pure decisions that need no machine.

  It replaces `@systemfsoftware/effect-cell-types`, which gets no further releases. `Workflow.make` moves here and returns an object: call `workflow.decide(command)` instead of `workflow(command)`. Commands can be any schema, and the instrumentation exports are gone. `Cell`, `Sandwich`, `Blueprint` and `Handle` have no replacement; write plain Effect programs and services.
