# @systemfsoftware/module-check

A read-only check that the TypeScript files of one package are one module each: every file holds at most one boundary.

A package adopts it one package at a time by adding the command after its typecheck:

```bash
module-check --project .
```

`--project` takes a package directory or a tsconfig path. It reads the files that tsconfig lists (`files`, `include`, or its `references`), writes no file, keeps no cache on disk, and reports only files of the package it was run on. A package that has not added the command sees no change.

For the exact file list and resolution options, it runs the checked package's `tsc --showConfig -p` and follows `references`; inherited `include`, `files`, `exclude`, `paths`, `baseUrl` and `customConditions` therefore match what the type check sees. When `tsc` is missing or fails, the check fails and reports the raw error as a `[config]` finding.

## Boundaries

A boundary is one of these, recognised by the import its constructor resolves to, never by a filename or folder:

| Kind       | Counted when a declaration is initialized by                                                                                                  |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `decision` | `Workflow.make(...)` from `@systemfsoftware/effect-machine`                                                                                   |
| `machine`  | `Machine.make(...)` from `@systemfsoftware/effect-machine`, or `Workflow.make(...)` from `effect/workflow`                                    |
| `service`  | `Context.Service(...)` from `effect`, or `Machine.Service(...)` from `@systemfsoftware/effect-machine`                                        |
| `layer`    | `Layer.*(...)` from `effect`, or `X.layer(...)` where `X` is a service declaration reached through imports, re-exports and workspace packages |
| `table`    | `pgTable`, `mysqlTable`, `sqliteTable`, `singlestoreTable`, `gelTable` and their `*Creator` forms from `drizzle-orm`                          |

A service and its own layer in one file are two boundaries, refused even when the layer implements that service, whether the layer is an exported `Layer.effect(...)` beside the service or a static `layer` member on the service class.

A non-exported intermediate layer that is referenced only inside another layer declaration (for example `const base = Layer.succeed(...)` merged into one exported `layer`) counts as part of that one boundary. Two exported layers, two tables, two services, or a decision beside a machine are refused.

## Output

Each finding is one line:

```text
<file>:<line>:<column> [<rule>] found: <what was found>. fix: <the split to make>.
```

The command exits 0 when there are no findings, 1 when there are findings, and 2 on an argument or read error.

The library surface is the same engine:

```typescript
import { checkPackage, formatFinding } from '@systemfsoftware/module-check'

const result = checkPackage({ rootDir: '.' })
for (const finding of result.findings) console.log(formatFinding(finding))
```

## What it cannot see

- It is a syntax tree plus resolved imports, not a type checker. A boundary laundered through a generic factory, a structural `typeof` cast, `as any` or `as unknown as` can slip past it.
- Only a top-level declaration initialized directly by a boundary constructor, or reached through an alias chain, counts. A boundary built inside an ordinary helper function body is not seen.
- A boundary call whose name chain has an unreadable hop — a missing file or export, a re-export cycle, a computed member access on a namespace, or a destructuring rest — is reported as `[opaque-hop]` instead of being guessed.
- A boundary constructed through a non-literal dynamic `import(...)` is not seen.
- Boundary constructors are recognised for `effect`, `effect/workflow`, `@systemfsoftware/effect-machine` and `drizzle-orm`. A re-export through a third-party package outside the workspace is not followed.
- It reads only the files the tsconfig lists for findings, though it follows imports into workspace packages and tsconfig paths to classify names.
- It does not check files outside the package it was run on, so a package that has not adopted it is unaffected even when a dependency violates the rule.
