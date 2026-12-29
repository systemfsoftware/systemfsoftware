import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const a = Object.assign(Workflow.make(options), {})
export const b = Object.freeze(Workflow.make(options))
