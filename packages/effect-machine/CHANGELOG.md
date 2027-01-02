# @systemfsoftware/effect-machine

## 1.0.0-beta.5

### Minor Changes

- **A decision knows what time it is.** Every answer of a `Machine.record` gets `{ now }` as its third argument, so a daily limit or a deadline no longer depends on a day that the caller sends. `Store.handle` and `Store.deliver` take it from the clock. Calling `decide` yourself needs it too: `tank.decide(state, command, { now })`. `Check.run` also lets hours and days pass between commands.

  Fixed: a key or an id that holds a zero character made the Postgres store unavailable for that command, and half a surrogate pair could make two keys one. Both are saved and read back exactly now. In memory and in a Durable Object, delivering a command whose id held half a surrogate pair never returned; that is fixed too. In tables that an earlier beta wrote, a key or an id with a backslash in it is no longer found.

- Add `Domain`: records and processes joined into one bounded context, where every event is answered. `when` takes one entry for each event: the commands it causes, or `Domain.publish` for an event that other domains may hear. A sent command names its answer to every refusal it can get, and may be sent after a delay. These do not compile: an event nobody answers, a refusal nobody answers, a command of another domain, an answer to an event that never happens. A finished domain is a part like any other, so domains join into a bigger one that hears only what they publish. `Machine.record` and `Process` values carry the schemas of their commands and events, and the `Process` type takes its declared errors as a sixth parameter.

- **A command that nobody sends does not compile.** `Domain.make` takes `asks`, the commands that may come from outside. Every other command of its parts has to be sent by an event, so a forgotten refund or deadline is now a compile error: `"Refund is sent by nobody; send it, or add it to asks"`. `Store.handle` accepts only what may be asked, so nobody outside can send a command that only an event may cause.

  `Check.run` no longer takes `asks`; it sends the ones of the domain. Each step it shows a rule now has `now`, so a rule can speak of a day, and `sends`, the commands it causes and when each is `due`.

  **A pretend service can no longer hide a bug from the check.** Half the time `Check.run` gives a stage of a process another answer that its `needs` schema allows, instead of the one the test gives. A rule reads what a stage was told with `heard(stage)`. It also takes `examples`, commands to start from, and it looks harder for two commands that race. A facts schema may no longer need services to be encoded.

- **`Check.run` looks for the sequence of commands that breaks your domain.** Give it the domain, the commands people send and the rules that must always hold. It plays thousands of sequences on the real code, with crashes, races, late deliveries and deadlines, and fails with the shortest one it found that breaks a rule. Without any rule it still finds code that throws, a state that does not fit its schema, and an event or refusal that you declared but that never happens.

  It is a search, not a proof: passing means that no sequence it played broke a rule.

- Add `Process`: a whole business process as typed stages. Each stage is a tagged schema. Each step is a pure function that gets the stage before it and the facts its own stage needs, and answers with the next stage's data or a declared error. Facts are read in `gather`, the only part that does I/O, so the steps never learn where they come from. These do not compile: a skipped stage, a step that takes an earlier stage or does I/O, a stage value written by hand, a needed fact nobody gathers or a step ignores, an undeclared event or error, and a declared one that never happens. Two processes join with `andThen` when the last stage of one is the command of the next, and the result is a process again. Data that breaks its stage's schema, or a gathered fact that breaks its own, is refused as `Process.IllegalStage`.

- Add `Store` and `MemoryStore`: a domain that is saved and delivered. `Store.handle(domain)` saves the new state, the answer and the commands its events cause together or not at all, and gives a repeated id its first answer. `Store.deliver(domain)` runs one waiting command; a command that fails is tried again later and holds up no other, and after ten tries `Store.aside` lists it until `Store.retry`. What a save may change is written and proved in Bend: a waiting command is never lost, and none is answered twice. `key` in `Machine.record` reads from a command which record it is for.

- Add `Machine.record`: a thing with states that is saved between commands, with one answer for every state and every command. XState holds the states, refuses and moves; the types of `Machine` refuse what was forgotten. An answer gets its own state's data and ends with `State.enter(data, events)` inside `Machine.to(State)(…)`, with `Machine.stay(...events)`, or with an error that its command declares in `errors`. These do not compile: a command left unanswered in one state, a move to a state that the answer does not name, a named state that is never entered, an undeclared error or event, a declared one that never happens, and a state value written by hand. A next state that breaks its schema is refused as `Machine.IllegalState`.

- Export every type that the `Machine`, `Process` and `Domain` signatures name, so each can be written down. The declaration files are now written by `@systemfsoftware/api-extractor`.

- Add `PostgresStore` and `DurableObjectStore`: a domain that runs on `MemoryStore` runs on either with no change. `PostgresStore.layer` needs the `SqlClient` of `effect/sql`, and `PostgresStore.setUp` makes its tables. `DurableObjectStore.layer(ctx.storage)` makes its own tables and sets the object's alarm to the time the next command is due.

- Add `Together`: one command decided over several records, all saved or none. Give each record a role and each role its command; a forgotten record does not compile, each lifecycle still decides for itself, and optional `always` rules see all records before and after.

### Patch Changes

- The package's README now opens with the install command, a table of its parts and how to think about them, and describes lifecycles, processes and domains before machines.

- `Check.run` shows a rule the records that a refusal was decided on. When another command got in first, `before` held what that command left, so a rule such as "an account says it is not open only while it is not open" broke on a correct domain.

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
