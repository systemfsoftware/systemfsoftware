import { Schema as S } from 'effect'

export const Options = S.Struct({
  lane: S.optional(S.String),
})

export type Options = S.Schema.Type<typeof Options>

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A Gherkin feature in the folder named by the required `lane` option (for example `workerd`) declares its scenarios live.',
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    notLive:
      "This feature runs in the {{lane}} lane but is not declared live. Add `.live('<why it needs the real clock>')` before `.body(...)`. Without it effect-spec-runtime runs its scenarios under the simulation kernel's clock, the kernel fails under nodejs_compat (systemfsoftware/systemfsoftware#582), and the lane hangs after vitest's banner with no error.",
    configurationError:
      '`workerd-feature-live` requires the `lane` option: the folder name that holds its lane, for example "workerd", because the rule only judges files under that folder.',
  },
} as const
