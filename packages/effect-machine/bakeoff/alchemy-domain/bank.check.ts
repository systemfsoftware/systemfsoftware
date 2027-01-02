import { Story } from '@alchemy.run/domain/Story'
import * as Verify from '@alchemy.run/domain/Verify'
import * as NodeServices from '@effect/platform-node/NodeServices'
import * as Effect from 'effect/Effect'
import { Bank, BankHandlers } from './bank/Bank.model.ts'
import { CustomerApi } from './bank/CustomerApi.api.ts'
import { Payments } from './bank/Settlement/Payments.external.ts'
import { SupportApi } from './bank/SupportApi.api.ts'

const story = Story.make(Bank, { layer: BankHandlers, stub: [Payments] })

export const check = () =>
  Verify.model(Bank, {
    apis: [CustomerApi, SupportApi],
    source: new URL('./bank/Bank.model.ts', import.meta.url),
    story,
  }).pipe(Effect.provide(NodeServices.layer))
