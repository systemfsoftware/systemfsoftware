import { checkStock } from '../src/stock.workflow.js'

export const decide = (command: { id: string }) => checkStock.decide(command)
