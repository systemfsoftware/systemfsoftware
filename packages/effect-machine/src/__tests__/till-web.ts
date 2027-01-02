import { Program, Web } from '@systemfsoftware/effect-machine'
import { TillApi } from './till-api.js'
import { right, tillWith } from './till.js'
import { OpenTill, PayIn, PayOut } from './till.schema.js'

const { shop } = tillWith(right)

export const tillProgram = Web.open({ program: Program.make({ domain: shop }), api: TillApi })(({ to }) => ({
  till: {
    open: to(OpenTill)({
      asks: ({ payload: { id, till } }) => ({ id, command: OpenTill.make({ till }) }),
      happened: (events) => ({ events: events.length }),
      refused: { IsOpen: (refusal) => refusal },
    }),
    payIn: to(PayIn)({
      asks: ({ payload: { cents, id, till } }) => ({ id, command: PayIn.make({ till, cents }) }),
      happened: (events) => ({ events: events.length }),
      refused: { IsShut: (refusal) => refusal },
    }),
    payOut: to(PayOut)({
      asks: ({ payload: { cents, id, slip, till } }) => ({ id, command: PayOut.make({ till, slip, cents }) }),
      happened: (events) => ({ events: events.length }),
      refused: {
        IsShut: (refusal) => refusal,
        TooLittle: (refusal) => refusal,
        NeedsManager: (refusal) => refusal,
      },
    }),
  },
}))
