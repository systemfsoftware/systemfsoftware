import { Workflow } from '@app/x'

const opts = { decide: () => 'ship' }

export const settleOrder = Workflow.make(opts)
export const reserveStock = Workflow.make(opts)
