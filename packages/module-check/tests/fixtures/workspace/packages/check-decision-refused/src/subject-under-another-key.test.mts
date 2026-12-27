import { settleOrder } from '@fixture/decision-barrel'

declare const prop: (name: string, spec: object) => void

prop('settle', { oracle: settleOrder.decide })
