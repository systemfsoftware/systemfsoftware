import { checkStock } from './stock.workflow.js'

const ship = (decision: unknown) => decision
export const result = ship(checkStock)
