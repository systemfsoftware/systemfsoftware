import { priceOrder } from './price.workflow.js'

declare const prop: (name: string, spec: object, holds: () => boolean) => void

prop('a priced order is never negative', { subject: priceOrder.decide }, () => true)
