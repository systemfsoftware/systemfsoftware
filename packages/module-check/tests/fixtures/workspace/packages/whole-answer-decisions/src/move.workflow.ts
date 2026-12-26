import { Workflow } from '@systemfsoftware/effect-machine'
import { Result } from 'effect'
import { Moving } from './moving.js'

type Move = { readonly quantity: number; readonly onHand: number }

export const moveStock = Workflow.make({
  name: 'stock.move',
  decide: ({ quantity, onHand }: Move): Result.Result<Moving> =>
    Result.succeed(quantity <= onHand ? Moving.Moved({ quantity }) : Moving.Kept({ quantity: onHand })),
})
