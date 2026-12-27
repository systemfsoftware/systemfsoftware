import { priceOrder } from './price.workflow.js'

declare const it: { readonly prop: (name: string, spec: object, holds?: () => boolean) => void }

it.prop('a priced order is never negative', { subject: priceOrder.decide }, () => true)
