import { Effect, Schema as S } from 'effect'

export const Options = S.Struct({
  extraIoModules: S.Array(S.String).pipe(S.withDecodingDefaultType(Effect.succeed([] as const))),
})

export type Options = S.Schema.Type<typeof Options>

export const IO_MODULE = new RegExp(
  '^(?:' + [
    '(?:node:)?(?:fs|child_process|net|tls|dgram|dns|http|http2|https|cluster|worker_threads)',
    '@effect/(?:platform-(?:node|bun|node-shared)|sql-pg)',
    '@electric-sql/pglite',
    'pg',
    'postgres',
    'alchemy',
    '@alchemy\\.run/[^/]+',
    '@systemfsoftware/(?:alchemy-stack-layer|effect-gherkin-spec)',
    '@cloudflare/vitest-pool-workers',
    'cloudflare:[^/]+',
    'miniflare',
    'wrangler',
    'workerd',
    'playwright',
    '@playwright/test',
  ].join('|') + ')(?:/.*)?$',
  'u',
)

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A unit test under `src/` that is not an `*.integration.test.ts` or `*.integration.test.tsx` file imports no module that does I/O. The extraIoModules option names any additional packages that perform I/O for the repository that enables the rule.',
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    ioModule:
      '`{{module}}` does I/O, and a unit test under `src/` does none. Expected: call the decision with plain values and compare its whole answer. If only a real database, Worker or browser can show the behaviour, add a scenario to the stack that ships it, in its `tests/`.',
  },
} as const
