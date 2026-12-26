import { Workflow } from '@systemfsoftware/effect-machine'
import { Data, Result } from 'effect'

type ReserveLines = { readonly order: string }
type StockLine = Data.TaggedEnum<{
  LineReserved: { readonly sku: string }
  LineBackordered: { readonly sku: string }
}>
const { LineReserved, LineBackordered } = Data.taggedEnum<StockLine>()

export const reserveLines = Workflow.make<ReserveLines, ReadonlyArray<StockLine>>({
  name: 'stock.reserve_lines',
  decide: ({ order }) =>
    Result.succeed([order.length > 0 ? LineReserved({ sku: order }) : LineBackordered({ sku: order })]),
})
