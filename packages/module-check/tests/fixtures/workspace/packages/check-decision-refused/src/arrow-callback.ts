import { Workflow } from '@systemfsoftware/effect-machine'
import { checkStock } from './stock.workflow.js'

const command = { id: 'order' }
export const results = [1, 2].map(() => Workflow.decide(checkStock, command))
