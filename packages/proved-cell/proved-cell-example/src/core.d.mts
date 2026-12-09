import type { Boundary } from '@systemfsoftware/proved-cell'
import type {
  ApproveOutcome,
  OrderWire,
  ReasonWire,
  RejectOutcome,
  SubmitOutcome,
  SubmittedWire,
} from './bridge.schema.js'

declare const core: {
  readonly submit: (
    drafted: { readonly $: 'Drafted'; readonly order: OrderWire },
    at: Boundary.StampWire,
  ) => typeof SubmitOutcome.Encoded
  readonly approve: (submitted: SubmittedWire, at: Boundary.StampWire) => typeof ApproveOutcome.Encoded
  readonly reject: (
    submitted: SubmittedWire,
    at: Boundary.StampWire,
    reason: ReasonWire,
  ) => typeof RejectOutcome.Encoded
}
export default core
