import { checkStock } from './stock.workflow.js'

export class Holder {
  readonly decision = checkStock
}
