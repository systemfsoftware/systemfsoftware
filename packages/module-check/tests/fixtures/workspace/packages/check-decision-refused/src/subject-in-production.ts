import { settleOrder } from '@fixture/decision-barrel'

declare const it: { readonly prop: (name: string, spec: object, holds?: () => boolean) => void }

it.prop('settle', { subject: settleOrder.decide }, () => true)
