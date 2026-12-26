import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Reserve = { readonly quantity: number; readonly onHand: number }
type StockAnswer = Data.TaggedEnum<{
  Reserved: { readonly quantity: number }
  Backordered: { readonly short: number }
}>
const { Reserved, Backordered } = Data.taggedEnum<StockAnswer>()

export const reserveStock = Workflow.make<Reserve, StockAnswer>({
  name: 'stock.reserve',
  decide: ({ quantity, onHand }) =>
    Result.succeed(quantity <= onHand ? Reserved({ quantity }) : Backordered({ short: quantity - onHand })),
})
