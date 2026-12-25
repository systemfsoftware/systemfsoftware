import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const first = Workflow.make(options)
