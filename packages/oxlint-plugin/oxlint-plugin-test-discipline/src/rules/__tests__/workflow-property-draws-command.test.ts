import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { workflowPropertyDrawsCommand } from '../workflow-property-draws-command.js'
import { createRuleTester } from './_tester.js'

const ruleTester = createRuleTester()

const ROOT = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-property-draws-command-')))

const files: Readonly<Record<string, string>> = {
  'src/settle.schema.ts': 'export class SettleLedger {}\nexport class Entry {}\n',
  'src/settle.workflow.ts':
    "import { SettleLedger } from './settle.schema.js'\nexport const settle = Workflow.make({ command: SettleLedger })\n",
  'src/inline.workflow.ts': 'export const inline = Workflow.make({ command: S.Struct({}) })\n',
  'src/own.workflow.ts': 'export class Close {}\nexport const close = Workflow.make({ command: Close })\n',
  'src/digest.ts': 'export const digestOf = (e) => e\n',
  'src/mod.ts': "export * from './settle.schema.js'\nexport { settle } from './settle.workflow.js'\n",
}

for (const [path, text] of Object.entries(files)) {
  mkdirSync(dirname(join(ROOT, path)), { recursive: true })
  writeFileSync(join(ROOT, path), text)
}

const FILE = join(ROOT, 'src/__tests__/settle.workflow.property.test.ts')

const property = (of: string, subject = 'settle.decide') => `
  import { Entry, SettleLedger } from '../settle.schema.js'
  import * as Schemas from '../settle.schema.js'
  import { settle } from '../settle.workflow.js'
  import { inline } from '../inline.workflow.js'
  import { Close, close } from '../own.workflow.js'
  import { digestOf } from '../digest.js'
  import * as Ledger from '../mod.js'
  const Local = S.Struct({ amount: S.Literals([1, 2]) })
  it.prop('∀c_Settle_≡Total', { ${of} subject: ${subject} }, (run, [c]) => true)
`

const refused = (name: string, of: string, actual: string, subject?: string) => ({
  name,
  code: property(of, subject),
  filename: FILE,
  errors: [{
    messageId: 'foreignDraw' as const,
    data: {
      name: 'a workflow property that draws something other than its workflow command',
      expected: 'of: [Command], where Command is the class the workflow under test declares as its command',
      actual,
      fix:
        'import the command class and draw it alone; when a drawn command is one the workflow should never see, tighten the command schema in the source, not the draw',
    },
  }],
})

const accepted = (name: string, of: string, subject?: string) => ({
  name,
  code: property(of, subject),
  filename: FILE,
})

const BUILT = 'a value built or declared in the test file'

ruleTester.run('workflow-property-draws-command', workflowPropertyDrawsCommand, {
  valid: [
    accepted('Should_Allow_Draw_When_ItIsTheWorkflowCommand', 'of: [SettleLedger],'),
    accepted('Should_Allow_Draw_When_TheSubjectIsTheWorkflowItself', 'of: [SettleLedger],', 'settle'),
    accepted('Should_Allow_Draw_When_TheCommandComesThroughANamespace', 'of: [Schemas.SettleLedger],'),
    accepted('Should_Allow_Draw_When_BothComeThroughAReExport', 'of: [Ledger.SettleLedger],', 'Ledger.settle.decide'),
    accepted('Should_Allow_Draw_When_TheWorkflowFileDeclaresItsCommand', 'of: [Close],', 'close'),
    accepted('Should_Ignore_Property_When_TheSubjectIsNoWorkflow', 'of: [Local],', 'digestOf'),
  ],
  invalid: [
    refused('Should_Refuse_Draw_When_AStructIsWrittenInline', 'of: [S.Struct({})],', BUILT),
    refused('Should_Refuse_Draw_When_ASchemaIsDeclaredInTheTest', 'of: [Local],', BUILT),
    refused('Should_Refuse_Draw_When_ACheckIsAddedToTheCommand', 'of: [SettleLedger.check(big)],', BUILT),
    refused(
      'Should_Refuse_Draw_When_AnotherImportedSchemaIsDrawn',
      'of: [Entry],',
      'a schema other than SettleLedger, the command of settle',
    ),
    refused(
      'Should_Refuse_Draw_When_AnotherWorkflowsCommandIsDrawn',
      'of: [Close],',
      'a schema other than SettleLedger, the command of settle',
    ),
    refused(
      'Should_Refuse_Draw_When_ASecondValueIsDrawn',
      'of: [SettleLedger, Entry],',
      '2 drawn values instead of the one command',
    ),
    refused('Should_Refuse_Draw_When_NothingIsDrawn', 'of: [],', '0 drawn values instead of the one command'),
    refused('Should_Refuse_Property_When_OfIsMissing', '', 'no of at all'),
    refused(
      'Should_Refuse_Draw_When_OfIsBuiltByACall',
      'of: drawsOf(SettleLedger),',
      'an of the rule cannot read as an array literal',
    ),
    refused(
      'Should_Refuse_Draw_When_TheWorkflowNamesNoCommandClass',
      'of: [SettleLedger],',
      'a draw the rule cannot compare, because inline names no traceable class as its command',
      'inline',
    ),
  ],
})
