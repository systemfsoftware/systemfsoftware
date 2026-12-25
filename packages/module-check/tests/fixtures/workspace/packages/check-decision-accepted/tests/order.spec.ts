import { settleOrder } from '@fixture/decision-barrel'

export const outcome = settleOrder.decide({ quantity: 1, onHand: 1 })
