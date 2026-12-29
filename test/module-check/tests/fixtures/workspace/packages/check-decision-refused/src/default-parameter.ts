import { checkStock } from './stock.workflow.js'

export const getDecision = (decision = checkStock) => decision
