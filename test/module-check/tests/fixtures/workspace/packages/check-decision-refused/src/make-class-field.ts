import { Workflow } from '@systemfsoftware/effect-machine'

export class Rules {
  static readonly settle = Workflow.make({} as never)
}

export const out = Rules.settle.decide({})
