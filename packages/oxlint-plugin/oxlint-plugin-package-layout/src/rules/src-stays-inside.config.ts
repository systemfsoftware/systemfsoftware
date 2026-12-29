import { Effect, Schema as S } from 'effect'

export const Options = S.Struct({
  aliasPrefixes: S.Array(S.String).pipe(S.withDecodingDefaultType(Effect.succeed([] as const))),
})

export type Options = S.Schema.Type<typeof Options>

export const meta = {
  type: 'problem',
  docs: {
    description:
      "Nothing outside a src directory imports from inside it. The aliasPrefixes option lists module specifier prefixes that resolve into the file's src directory; empty by default.",
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    srcFromOutside:
      '`{{specifier}}` is forbidden. Expected: code under `src` is reached only from the same `src`, or through its package name. Actual: `{{specifier}}` reaches into a `src` directory that does not hold this file. Fix: import the package by its own name, move this file into that `src`, or move the imported file out of `src`.',
  },
} as const
