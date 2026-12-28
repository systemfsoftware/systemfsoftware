import { Schema as S } from 'effect'

export const Options = S.Struct({
  applications: S.optional(S.Array(S.String)),
})

export type Options = S.Schema.Type<typeof Options>

export const INTEGRATION_TEST_BASENAME = /\.integration\.test\.tsx?$/u
export const GHERKIN_PACKAGE = '@systemfsoftware/effect-gherkin-spec' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A library holds no integration test. A file whose name ends in .integration.test.ts or .integration.test.tsx, or a test file that imports @systemfsoftware/effect-gherkin-spec at run time, must live under one of the application folders named by the required applications option. Application folders are relative to the working directory the linter runs in (the rule context cwd); when lint runs from a package folder, prefix them with the path to the repository root, for example ["../../apps/", "../../test/"]. Type-only imports pass.',
  },
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    integrationTestInLibrary:
      '`{{name}}` is an integration test in a library. It is refused because it starts a real service and reruns with every dependent. Expected: integration tests live only in application folders ({{applications}}). Fix: write a property or unit test beside the code, or put the scenario in the application that ships it.',
    configurationError:
      '`no-integration-test-in-library` requires the `applications` option: a list of folders relative to the working directory the linter runs in, for example ["apps/", "test/"]. When lint runs from a package folder, state the repository folders from there, for example ["../../apps/", "../../test/"], because the rule cannot tell an application from a library without it.',
  },
} as const
