import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export class Rules {
  static accept = Workflow.make(options)
  static refuse = Workflow.make(options)
}
