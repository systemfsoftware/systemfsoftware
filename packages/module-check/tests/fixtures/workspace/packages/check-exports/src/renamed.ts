import { orderId as importedOrderId } from './order-id.js'
import type { OrderId as ImportedOrderIdType } from './order-id.js'
import * as shelf from './shelf.schema.js'

export type OrderId = ImportedOrderIdType
export type TrimValue = typeof importedOrderId
export const trimId: TrimValue = importedOrderId
export const Shelf = shelf.Shelf
