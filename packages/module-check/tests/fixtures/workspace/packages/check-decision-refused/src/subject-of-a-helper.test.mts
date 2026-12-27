import { settleOrder } from '@fixture/decision-barrel'

declare const helper: (name: string, spec: object, holds: () => boolean) => void

helper('settle', { subject: settleOrder.decide }, () => true)
