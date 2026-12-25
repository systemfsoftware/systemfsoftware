import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const [a, b] = [Workflow.make(options), Workflow.make(options)]
