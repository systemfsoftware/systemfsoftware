import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const pick = (strict: boolean) => strict ? Workflow.make(options) : Workflow.make(options)
