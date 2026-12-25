import { Workflow } from '@systemfsoftware/effect-machine'

let settle: any
settle = Workflow.make({} as never)
export const out = settle.decide({})
