import { Workflow } from '@systemfsoftware/effect-machine'

export const rules = { settle: Workflow.make({} as never) }
export const out = rules.settle.decide({})
