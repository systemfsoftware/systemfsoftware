import { Boundary } from '@systemfsoftware/proved-cell'
import { ApproveWorkflow, type Reason } from 'proved-cell-example'

export const rawNumberIsNotU32 = (): Boundary.U32 => {
  // @ts-expect-error a raw number is not a branded U32; only its codec builds one
  const value: Boundary.U32 = 7
  return value
}

export const unknownReasonTag = (): Reason => {
  // @ts-expect-error an unknown variant tag is not a Reason
  const reason: Reason = { _tag: 'NotAReason' }
  return reason
}

export const approveFromWrongShape = () =>
  // @ts-expect-error approve takes a submitted command; a bare order lacks total, at and stamp
  ApproveWorkflow({ order: {} as never, at: {} as never, stamp: {} as never })
