# @systemfsoftware/module-check

A read-only check that the TypeScript files of one package are one module each: every file holds at most one boundary.

A package adopts it one package at a time by adding the command after its typecheck:

```bash
module-check --project .
```

`--project` takes a package directory or a tsconfig path. It reads the files that tsconfig lists (`files`, `include`, or its `references`), writes no file, keeps no cache on disk, and reports only files of the package it was run on. A package that has not added the command sees no change.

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

## Line limit

A file is refused as `[line-limit]` when it holds more than 300 lines of code. Every checked source file is covered, schema, table, test and re-export files included, with no exemption by name, folder, comment, kind or generated-code marker, and no option to change the limit.

A line counts when at least one token that is not a comment stands on it. Blank lines and lines holding only a comment do not count. A template string or JSX text that spans several lines counts on each line it covers that is not blank. A leading shebang is trivia, not code.

The finding gives the file's line count and the limit, and says to move one thing the file holds, with its own exports, to a file named for it, and never cut it into numbered parts. When the file has a top-level declaration, the finding names one.

## Decision calls

A decision is a value made by `Workflow.make` from `@systemfsoftware/effect-machine`, followed through local and workspace imports and re-exports. Outside a test file, a `Workflow.make(...)` call must be the direct initialiser of a top-level `const`. Production code may use a decision only in three places:

1. where it is made, or a plain re-export under the same name;
2. `yield* Workflow.decide(x, command)` directly in the generator body of a named `Effect.fn('<name>')` (including the `{ self: this }` method form), where the first argument resolves to a known decision;
3. `decide: { workflow: x, command }` in `Machine.work`.

A test file whose name matches the runner pattern `*.{test,spec}.{ts,tsx,mts,cts}` may also call `x.decide(command)` directly, and the same direct call is allowed inside `@systemfsoftware/effect-machine` itself.

Every other reference is refused: `x(command)`, `x.decide(command)` in production, `Effect.fromResult(x.decide(command))`, aliases, destructuring, passing, returning, storing or defaulting a decision, renaming on import or export, `Workflow.decide` used as a value, with its first argument a parameter or unresolved value, or outside a named `Effect.fn` generator body, and a computed, dynamic or unreadable hop. A module namespace that holds a decision may only be read as a plain `wf.name`; passing, spreading or `Object.values(wf)` is reported as `[opaque-hop]`. An unreadable workspace import or re-export is refused once at the import or export, whatever is done with the name; an import from outside the workspace and an `import type` are not refused. A `typeof decision` type query is allowed; naming `MadeWorkflow` or `WorkflowBrand` in an annotation outside the library is refused.

## Output

Each finding is one line:

```text
<file>:<line>:<column> [<rule>] found: <what was found>. fix: <the split to make>.
```

A `Workflow.make` call outside a test file that is held in an object or array, on a class field, returned from a factory, called inline, assigned later, or wrapped in an identity call is refused even when the held decision is never used.

The command exits 0 when there are no findings, 1 when there are findings, and 2 on an argument or read error.

The library surface is the same engine:

```typescript
import { checkPackage, formatFinding } from '@systemfsoftware/module-check'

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

It does not read `moduleSuffixes`, so it may follow `x.ts` where `tsc` reads `x.ios.ts`. It does not read `rootDirs` either, so an import that needs it is refused as `[opaque-hop]`.

It also does not count:

- a layer that is only named, not built (`Layer.empty`, `Store.layer`);
- `X.layer(...)` where `X` comes from a workspace package read through its built `.d.ts`, which declares the service but calls no constructor;
- a layer built by another library's own helper (`PgClient.layer(...)`);
- anything made by a constructor of a library not listed above, or re-exported through a package outside the workspace.

Findings cover only the files the tsconfig lists inside the package. It follows imports into other workspace packages to name things, and never reports their files.
