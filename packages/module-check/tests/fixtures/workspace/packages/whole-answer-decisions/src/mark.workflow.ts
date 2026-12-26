import { Workflow } from '@systemfsoftware/effect-machine'
import { Result, Schema } from 'effect'

type Mark = { readonly quantity: number }
type Marked = { readonly _tag: 'Marked'; readonly quantity: number }
export class StockNotFound extends Schema.TaggedError<StockNotFound>()('StockNotFound', {}) {}

export const markStock = Workflow.make({
  name: 'stock.mark',
  decide: ({ quantity }: Mark): Result.Result<Marked, StockNotFound> => Result.succeed({ _tag: 'Marked', quantity }),
})
