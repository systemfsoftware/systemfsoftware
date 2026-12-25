import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

const build = () => Workflow.make(options)

export const first = build()
export const second = build()
