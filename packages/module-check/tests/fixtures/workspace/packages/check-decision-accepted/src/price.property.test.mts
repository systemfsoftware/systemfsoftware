import { priceOrder } from './price.workflow.js'

declare const it: { readonly law: { readonly deterministic: (name: string, spec: object) => void } }

it.law.deterministic('an order is priced the same way twice', { subject: priceOrder })
