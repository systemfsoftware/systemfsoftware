import { Workflow } from '@systemfsoftware/effect-machine'

const build = () => Workflow.make({} as never)
const settle = build()
export const out = settle.decide({})
