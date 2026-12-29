import { Workflow } from '@systemfsoftware/effect-machine'
import { Layer } from 'effect'

const options = { decide: () => 'Done' }

export const a = { x: Workflow.make(options), l: Layer.empty }
export const b = { x: Workflow.make(options), l: Layer.empty }
