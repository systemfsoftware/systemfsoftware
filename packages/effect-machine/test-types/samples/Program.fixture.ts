import { MemoryStore, Program } from '@systemfsoftware/effect-machine'
import * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiEndpoint from 'effect/http-api/HttpApiEndpoint'
import * as HttpApiGroup from 'effect/http-api/HttpApiGroup'
import * as Schema from 'effect/Schema'
import { Pack, Pay, Refund, sales } from './Shop.fixture.js'

const Done = Schema.Struct({ done: Schema.Boolean })
const Ask = Schema.Struct({ id: Schema.String, cents: Schema.Int })

export const api = HttpApi.make('Sales').add(
  HttpApiGroup.make('sales').add(
    HttpApiEndpoint.post('pay', '/pay', { payload: Ask, success: Done, error: Schema.String }),
    HttpApiEndpoint.post('pack', '/pack', { payload: Ask, success: Done, error: Schema.String }),
    HttpApiEndpoint.post('refund', '/refund', { payload: Ask, success: Done, error: Schema.String }),
  ),
)

export const program = Program.make({ domain: sales, api, uses: MemoryStore.layer })

interface Asked {
  readonly payload: { readonly id: string; readonly cents: number }
}

const happened = () => ({ done: true })

export const everyDoor = ({ to }: Program.Opening<typeof sales>) => ({
  sales: {
    pay: to(Pay)({
      asks: ({ payload: { cents, id } }: Asked) => ({ id, command: Pay.make({ cents }) }),
      happened,
      refused: { AlreadyPaid: () => 'paid before' },
    }),
    pack: to(Pack)({
      asks: ({ payload: { cents, id } }: Asked) => ({ id, command: Pack.make({ cents }) }),
      happened,
      refused: { TooHeavy: ({ _tag }) => _tag },
    }),
    refund: to(Refund)({
      asks: ({ payload: { id } }: Asked) => ({ id, command: Refund.make({}) }),
      happened,
      refused: { NotPaid: () => 'not paid' },
    }),
  },
})

export const declared = program.doors(everyDoor)
