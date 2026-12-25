import { Payments } from '#payments'
import { Context } from 'effect'

export const paymentsLayer = Payments.layer({ charge: () => undefined })

export class Audit extends Context.Service<never, object>()('shop/Audit') {}
