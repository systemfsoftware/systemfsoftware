import { settleOrder } from '@fixture/decision-barrel'

const ship = (decision: unknown) => decision
export const result = ship(settleOrder)
