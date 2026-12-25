import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }
const keep = (_kept: unknown) => (_target: unknown, _context: unknown): void => {}

export const accept = Workflow.make(options)

export class Rules {
  @keep(Workflow.make(options))
  value = 1
}
