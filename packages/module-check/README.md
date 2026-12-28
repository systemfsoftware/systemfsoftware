# @systemfsoftware/module-check

A read-only check that the TypeScript files of one package are one module each. It refuses a file from both sides:

- A file **divides** when it holds two boundaries, or exports that share nothing.
- A file **joins its reader** when it only declares a shape, and one other file is all that reads it.

It ships inside `@systemfsoftware/effect-machine`; this package is private. Add `oxc-parser` to your development dependencies, and `@systemfsoftware/effect-machine` too unless your program already depends on it.

A package adopts it one package at a time, by adding the plugin to its Vite, Vitest or tsdown config:

```typescript
import { moduleCheck } from '@systemfsoftware/effect-machine/module-check/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({ plugins: [moduleCheck()] })
```

The build or the test run then stops before it starts, and the error lists each file with the change to make. The plugin reads the files from disk, so a run of one test gets the same verdict as a run of all of them. It checks once at the start, so a watch run has to be started again to check again. It checks the nearest package to Vite's root; pass `rootDir` to name another.

The same check is a command:

```bash
module-check --project .
```

`--project` takes a package directory or a tsconfig path. It reads the files that tsconfig lists (`files`, `include`, or its `references`), writes no file, keeps no cache on disk, and reports only files of the package it was run on. A package that has added neither the plugin nor the command sees no change.

For the exact file list and resolution options, it runs the checked package's `tsc --showConfig -p` and follows `references`; inherited `include`, `files`, `exclude`, `paths`, `baseUrl` and `customConditions` therefore match what the type check sees. When `tsc` is missing or fails, the check fails and reports the raw error as a `[config]` finding.

Each file is resolved with the options of the config that lists it, and a file two configs list is read under both, as `tsc` does. `paths` works as in `tsc`: only the best-matching pattern, its targets in order, read from the directory of the config that declares it.

## Boundaries

A boundary is one of these, recognised by the import its constructor resolves to, never by a filename or folder:

| Kind       | One boundary for each                                                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decision` | `Workflow.make(...)` call, from `@systemfsoftware/effect-machine`                                                                                                                                                      |
| `machine`  | `Machine.make(...)` call from `@systemfsoftware/effect-machine`, or `Workflow.make(...)` call from `effect/workflow`                                                                                                   |
| `service`  | `Context.Service(...)` from `effect` or `Machine.Service(...)` from `@systemfsoftware/effect-machine`, each time a key makes a service                                                                                 |
| `table`    | `pgTable`, `mysqlTable`, `sqliteTable`, `singlestoreTable` or `gelTable` call from `drizzle-orm`, also through a `*TableCreator` or a `pgSchema(...).table`                                                            |
| `layer`    | outermost layer expression: `Layer.*(...)` from `effect`, `X.layer(...)` where `X` is a service declaration, a `pipe` ending in a layer, or a function returning one. `Layer.build` and `Layer.launch` are not layers. |

The call counts wherever it stands: in an object, an array, a class, a condition, a default export or a function body. A helper function holding one constructor call is one boundary, however often it is called.

A service and its own layer in one file are two boundaries, refused even when the layer implements that service, whether the layer is an exported `Layer.effect(...)` beside the service or a static `layer` member on the service class.

All the calls inside one layer expression are that one boundary. An unexported layer used only inside other layers (for example `const base = Layer.succeed(...)` merged into one exported `layer`) is part of them.

## Exports that belong together

A file is refused as `[unrelated-exports]` when its exports form two or more groups that share nothing.

- The points are the top-level declarations of the file. A value and a type of one name are one point, and so are the names one destructuring declarator binds.
- Two points are joined when one names the other, as a value or as a type. A private helper joins the exports that use it. Two exports that only use the same import are not joined.
- A group counts when it holds an export. A file that only re-exports has no groups; a re-export inside any other file is a point of its own, joined only to what uses the same import.
- A comment, a statement that declares nothing (`void other`, `if (import.meta.vitest) { ... }`), a parameter label in a type and a shadowed name join nothing.
- No file is exempt by name, folder, comment or generated-code marker.

When the groups are alternatives of one thing, such as the errors of one operation, join them in one exported union. Otherwise give each group its own file named for what it holds. A file whose declarations only rename imports (`export const A = Imported`) passes once it re-exports them instead: `export { Imported as A } from "..."`; a `type A = typeof Imported` of an imported value instead needs `export type A = typeof import("...").Imported`.

## Shapes with one reader

A file is refused as `[single-reader-shape]` when all of these hold:

- It declares only types and schemas. A schema is an expression made only of calls into Effect's `Schema*` modules and `pipe`, over plain values, or a class with an empty body that extends one. A private `const` may also hold a plain value. A function, a class member or any other statement makes the file more than a shape.
- Exactly one other file of the package reads it, and a declaration of that file uses it by its own name, not through a namespace. Every file of every config the tsconfig references counts, tests included, and so does every form of import and any relative string that names the file.
- No other package can reach it, through an entry of `package.json` or a chain of re-exports from one.
- It holds no boundary, its exports are one group, and what it imports as a value from its own package is a shape too.

Move its declarations into the reader and delete the file. They arrive without `export`, so the reader gains no boundary and no unrelated group, and a join never asks a file to divide.

A small file that does more than declare a shape is left alone, however few files read it. So is the whole package when an entry of its `package.json` leads to no file of its tsconfig, since the check cannot tell what is public.

## Decision calls

A decision is a value made by `Workflow.make` from `@systemfsoftware/effect-machine`, followed through local and workspace imports and re-exports. Outside a test file, a `Workflow.make(...)` call must be the direct initialiser of a top-level `const`. Production code may use a decision only in three places:

1. where it is made, or a plain re-export under the same name;
2. `yield* Workflow.decide(x, command)` directly in the generator body of a named `Effect.fn('<name>')` (including the `{ self: this }` method form), where the first argument resolves to a known decision;
3. `decide: { workflow: x, command }` in `Machine.work`.

Test code may name a decision in one place more: as the `subject` of a property or a law, `it.prop(name, { subject: x, ... }, predicate)`. It may not use `Workflow.decide` at all, even inside a named `Effect.fn`; a test of an operation runs the operation. Test code is a file named `*.{test,spec}.{ts,tsx,mts,cts}` and any file in a `test`, `tests`, `__tests__` or `__fixtures__` folder.

Every other reference is refused: `x(command)`, `x.decide(command)`, aliases, destructuring, passing, returning, storing or defaulting a decision, renaming on import or export, `Workflow.decide` used as a value, with its first argument a parameter or unresolved value, or outside a named `Effect.fn` generator body, and a computed, dynamic or unreadable hop. A module namespace that holds a decision may only be read as a plain `wf.name`; passing, spreading or `Object.values(wf)` is reported as `[opaque-hop]`. An unreadable workspace import or re-export is refused once at the import or export, whatever is done with the name; an import from outside the workspace and an `import type` are not refused. A `typeof decision` type query is allowed; naming `MadeWorkflow` or `WorkflowBrand` in an annotation outside the library is refused.

## Whole answers

The outcome of `yield* Workflow.decide(x, command)` is refused as `[whole-answer]` when it is forced out, half read or swallowed. The rule follows the outcome through local `const` aliases, conditionals and loops in the same function.

- Read in full: `Match.value(outcome)` or `pipe(outcome, Match.value, ...)` closed by `Match.tagsExhaustive` or `Match.exhaustive`; or leaving the whole outcome alone in a return, helper call, array, object or promise. A list outcome is read by going over every member (`for...of`, a called `map`, `flatMap`, `forEach`, `reduce`, `reduceRight` or `values`). An outcome with one variant has nothing left to match, and a decision with no error has nothing left to handle.
- Forced out: the outcome is given to `Result.getOrThrow`, `Option.getOrElse`, `Effect.orDie` or an `Effect.run*` function, or goes through a type assertion, `!`, string coercion or `throw`.
- Half read: dropped, destructured, a field (`_tag` too) read outside the match, tested with `Predicate.isTagged` or `Schema.is`, `Match.orElse` or `Match.option`, a `Match` chain that does not close every case, or any `switch` on `_tag`. A `switch` that leaves a case out still compiles, so `Match` is the one way to read an outcome.
- Swallowed: a typed error of the decision handled without its name, by a handler such as `Effect.catch`, `Effect.orDie`, `Effect.ignore`, `Effect.match`, `Effect.catchCause`, `Effect.result` or `Effect.exit`, or by the `orElse` argument of `Effect.catchTag` and `Effect.catchTags`. Let the errors propagate or name each one. A catch-all is accepted once every error of the decision was named before it.

Handlers are read in the order they run: the arguments after the generator in `Effect.fn('<name>')(function*() { ... }, handler)`, through `flow(...)` and `(self) => self.pipe(...)`, and a `.pipe(...)` on the operation when it is called where it is defined. A handler held under another name is not followed. When the decision's `error` schema or a handler's tags cannot be read, the errors count as not named.

The rule reads syntax and resolved imports, not types. It does not follow an outcome that leaves the operation: a returned outcome or an outcome passed whole to a helper is accepted, and how the caller or helper reads it is not checked here. It does not inspect the inside of `Workflow.make`, and it reads a list outcome by its iteration, not each member's tags. An outcome held in an object and read from there is not followed either.

## Output

Each finding is one line:

```text
<file>:<line>:<column> [<rule>] found: <what was found>. fix: <the split to make>.
```

A `Workflow.make` call outside a test file that is held in an object or array, on a class field, returned from a factory, called inline, assigned later, or wrapped in an identity call is refused even when the held decision is never used.

The command exits 0 when there are no findings, 1 when there are findings, and 2 on an argument or read error.

The library is the same engine:

```typescript
import { checkPackage, formatFinding } from '@systemfsoftware/effect-machine/module-check'

const result = checkPackage({ rootDir: '.' })
for (const finding of result.findings) console.log(formatFinding(finding))
```

## What it refuses to guess

A workspace import or re-export whose name it cannot follow is reported once at that import or re-export as `[opaque-hop]`: a missing file or export, or a named re-export cycle. A module namespace that re-exports mutually with another module is followed through the cycle; a rest destructuring from it is reported only when the namespace holds a decision or an export the engine cannot read. A module outside the workspace is not reported, and neither is an `import type`. A rest destructuring that may hold a decision is reported at its declaration. A computed member access on a namespace (`Workflow[name]`) or a module imported with `import(name)` and called is also reported as `[opaque-hop]`.

## What it cannot see

It reads syntax and resolves imports; it is not a type checker. It counts calls written against a constructor's name, so it misses a constructor that is handed on as a value:

- passed to another function (`items.map(Workflow.make)`, `wrap(Workflow.make)(options)`, `Reflect.apply`);
- called through `.call` or `.apply`;
- received as a parameter, including `import('...').then((module) => ...)`;
- stored in an object or returned by a function, then called from there;
- assigned after its declaration, or picked by a condition (`(flag ? Workflow : other).make`).

The exports rule reads what is named, not why. It accepts two unrelated things that an author ties together: an object or namespace that lists both (`export const all = { parse, format }`), one object or namespace holding unrelated members, an unexported type or constant that names or is named by both, and a mention in dead code or after `void` inside a function.

It does not read `moduleSuffixes`, so it may follow `x.ts` where `tsc` reads `x.ios.ts`. It does not read `rootDirs` either, so an import that needs it is refused as `[opaque-hop]`.

The one-reader rule sees only the files the tsconfig lists. A shape that a plain JavaScript file reads, or a file a glob or a path built at run time reads, counts as unread by it.

It also does not count:

- a layer that is only named, not built (`Layer.empty`, `Store.layer`);
- `X.layer(...)` where `X` comes from a workspace package read through its built `.d.ts`, which declares the service but calls no constructor;
- a layer built by another library's own helper (`PgClient.layer(...)`);
- anything made by a constructor of a library not listed above, or re-exported through a package outside the workspace.

Findings cover only the files the tsconfig lists inside the package. It follows imports into other workspace packages to name things, and never reports their files.
