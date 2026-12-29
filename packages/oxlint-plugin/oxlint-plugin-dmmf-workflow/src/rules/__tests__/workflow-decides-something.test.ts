import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'
import { workflowDecidesSomething } from '../workflow-decides-something.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } })

const DIR = join(tmpdir(), `workflow-decides-${process.pid}`)
mkdirSync(DIR, { recursive: true })
writeFileSync(
  join(DIR, 'schema.ts'),
  `import * as S from 'effect/Schema'
export class ExportedYes extends S.TaggedClass<ExportedYes>()('ExportedYes', { id: S.String }) {}
export class ExportedEmpty extends S.TaggedClass<ExportedEmpty>()('ExportedEmpty', {}) {}
export const ImportedOption = S.Union([ExportedYes, ExportedEmpty])
export const ImportedThree = S.Union([
  S.TaggedStruct('Red', { n: S.Number }),
  S.TaggedStruct('Amber', {}),
  S.TaggedStruct('Green', {}),
])
`,
)
vitest.afterAll(() => rmSync(DIR, { recursive: true, force: true }))

const IMPORT = `import { Workflow } from '@systemfsoftware/effect-machine'\nimport * as S from 'effect/Schema'\n`
const CLASSES = `class Only extends S.TaggedClass<Only>()('Only', { id: S.String }) {}
const Row = S.TaggedStruct('Row', {})
const Accepted = S.TaggedStruct('Accepted', {})
const Refused = S.TaggedStruct('Refused', {})
class Charged extends S.TaggedClass<Charged>()('Charged', { receipt: S.String }) {}
class Declined extends S.TaggedClass<Declined>()('Declined', { reason: S.String }) {}
class Failure extends S.TaggedError<Failure>()('Failure', { cause: S.String }) {}
`

const run = (decision: string, error = 'S.Never', extra = '') =>
  `${IMPORT}${extra}${CLASSES}export const w = Workflow.make({ command: Only, decision: ${decision}, error: ${error}, decide: (c: unknown) => c as never })\n`

const FILE = join(DIR, 'order.workflow.ts')
const err = (messageId: string, outcomes: string) => [{ messageId, data: { outcomes } }]

ruleTester.run('workflow-decides-something', workflowDecidesSomething, {
  invalid: [
    {
      name: 'Should_Refuse_When_OneOutcomeIsOneClass',
      filename: FILE,
      code: run('Only'),
      errors: err('singleOutcome', 'Only'),
    },
    {
      name: 'Should_Refuse_When_ListHasOneElementVerdict',
      filename: FILE,
      code: run('S.Array(Row)'),
      errors: err('singleOutcome', 'Row'),
    },
    {
      name: 'Should_Refuse_When_TwoOutcomesAreBothEmpty',
      filename: FILE,
      code: run('S.Union([Accepted, Refused])'),
      errors: err('twoEmptyOutcomes', 'Accepted, Refused'),
    },
    {
      name: 'Should_Refuse_When_OneOfTwoOutcomesIsEmpty',
      filename: FILE,
      code: run('S.Union([Charged, S.TaggedStruct("Empty", {})])'),
      errors: err('oneEmptyOutcome', 'Charged, Empty'),
    },
    {
      name: 'Should_Refuse_When_DecisionUnionIsInAnImportedSchemaModule',
      filename: FILE,
      code: run('ImportedOption', 'S.Never', `import { ImportedOption } from './schema.js'\n`),
      errors: err('oneEmptyOutcome', 'ExportedYes, ExportedEmpty'),
    },
  ],
  valid: [
    {
      name: 'Should_Pass_When_ThreeOutcomesIncludeTwoEmptyOnes',
      filename: FILE,
      code: run('S.Union([Accepted, Refused, Only])'),
    },
    {
      name: 'Should_Pass_When_BothOfTwoOutcomesCarryFields',
      filename: FILE,
      code: run('S.Union([Charged, Declined])'),
    },
    {
      name: 'Should_Pass_When_TwoEmptyOutcomesHaveTypedError',
      filename: FILE,
      code: run('S.Union([Accepted, Refused])', 'Failure'),
    },
    {
      name: 'Should_Pass_When_ListAnswersCarryRealUnions',
      filename: FILE,
      code: run('S.Array(ImportedThree)', 'S.Never', `import { ImportedThree } from './schema.js'\n`),
    },
    {
      name: 'Should_Pass_When_DecisionImportCannotBeResolved',
      filename: FILE,
      code: run('Ext', 'S.Never', `import { Ext } from './not-on-disk.js'\n`),
    },
    {
      name: 'Should_Pass_When_ErrorIsNotNever',
      filename: FILE,
      code: run('Only', 'S.String'),
    },
    {
      name: 'Should_Pass_When_WorkflowSitsInInSourceTestBlock',
      filename: join(DIR, 'in-source.ts'),
      code: `if (import.meta.vitest !== void 0) {\n${run('S.Union([Accepted, Refused])')}\n}\n`,
    },
  ],
})
