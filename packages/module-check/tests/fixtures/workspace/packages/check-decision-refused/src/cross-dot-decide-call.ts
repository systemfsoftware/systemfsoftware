import { settleOrder } from '@fixture/decision-barrel'

const command = { quantity: 1, onHand: 1 }
export const result = settleOrder.decide(command)
