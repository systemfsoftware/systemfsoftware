import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const { a, b } = { a: Workflow.make(options), b: Workflow.make(options) }
