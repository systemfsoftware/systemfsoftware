import { Effect, Schema as S } from 'effect'

export const Options = S.Struct({
  stackPackage: S.String.pipe(S.withDecodingDefaultType(Effect.succeed(''))),
})

export type Options = S.Schema.Type<typeof Options>

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A *.run.ts entry exports only its default Stack(...), which is Alchemy.Stack(...) or Stack(...) imported from the module named by the stackPackage option (empty by default).',
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    configurationError:
      '`run-file-default-stack` received an invalid `stackPackage` option. Expected: a string naming the module whose `Stack` named import is accepted, or omitted (empty by default). Actual: `stackPackage` is not a string. Fix: set `stackPackage` to a string or remove the option.',
    namedExport:
      '`{{name}}` is forbidden. Expected: a `*.run.ts` file exports only its default `Stack(...)`. Actual: `{{name}}` is exported. Fix: remove the `export` keyword so the declaration stays private in this run file.',
    defaultNotStack:
      'The default export is forbidden. Expected: {{expected}}. Actual: `export default {{actual}}`. Fix: {{fix}}.',
  },
} as const
