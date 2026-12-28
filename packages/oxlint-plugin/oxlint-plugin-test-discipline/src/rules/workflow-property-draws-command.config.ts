import { MESSAGE } from './path.config.js'

export const NAME = 'a workflow property that draws something other than its workflow command' as const

export const EXPECTED =
  'of: [Command], where Command is the class the workflow under test declares as its command' as const

export const FIX =
  'import the command class and draw it alone; when a drawn command is one the workflow should never see, tighten the command schema in the source, not the draw' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'An it.prop whose subject is a workflow draws exactly that workflow command. The rule follows the drawn class and the `command` of the `Workflow.make` call to the files that declare them and requires the same class. A struct, literal set, constant, check or other schema written in the test is a constraint the workflow does not have, so the property holds over inputs the test invented.',
  },
  schema: [],
  messages: {
    foreignDraw: MESSAGE,
  },
} as const
