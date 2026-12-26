import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type Release = { readonly quantity: number; readonly onHand: number }
type Released = { readonly _tag: 'Released'; readonly quantity: number }
interface Held {
  readonly _tag: 'Held'
  readonly quantity: number
}
class StockMissing extends Data.TaggedError('StockMissing')<{}> {}
class StockLocked extends Data.TaggedError('StockLocked')<{}> {}

export const releaseStock = Workflow.make<Release, Released | Held, StockMissing | StockLocked>({
  name: 'stock.release',
  decide: ({ quantity, onHand }) =>
    quantity <= onHand
      ? Result.succeed({ _tag: 'Released', quantity })
      : Result.succeed({ _tag: 'Held', quantity: onHand }),
})
