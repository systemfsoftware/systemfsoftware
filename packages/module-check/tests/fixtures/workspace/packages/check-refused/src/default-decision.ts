import { Workflow } from '@systemfsoftware/effect-machine'

const options = { decide: () => 'Done' }

export const named = Workflow.make(options)
export default Workflow.make(options)
