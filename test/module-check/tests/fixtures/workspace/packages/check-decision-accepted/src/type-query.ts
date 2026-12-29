import type { settleOrder } from '@fixture/decision-barrel'
import { priceOrder } from './price.workflow.js'

export type PriceDecision = typeof priceOrder
export type SettleDecision = typeof settleOrder
