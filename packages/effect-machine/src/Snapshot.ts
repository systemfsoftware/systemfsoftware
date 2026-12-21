import { Schema } from 'effect'

export interface SnapshotWire {
  readonly machineId: string
  readonly version: number
  readonly snapshot: unknown
}

export class SnapshotDecodeError
  extends Schema.TaggedError<SnapshotDecodeError, { readonly brand: unique symbol }>()('SnapshotDecodeError', {
    machineId: Schema.String,
    issue: Schema.instanceOf(Schema.SchemaError),
  })
{
  override get message(): string {
    return `Snapshot for machine "${this.machineId}" could not be decoded: ${this.issue.message}`
  }
}

export class SnapshotVersionMismatchError
  extends Schema.TaggedError<SnapshotVersionMismatchError, { readonly brand: unique symbol }>()(
    'SnapshotVersionMismatchError',
    {
      expectedMachineId: Schema.String,
      actualMachineId: Schema.String,
      expectedVersion: Schema.Number,
      actualVersion: Schema.Number,
    },
  )
{
  override get message(): string {
    return `Snapshot is for machine "${this.actualMachineId}" version ${this.actualVersion}, expected "${this.expectedMachineId}" version ${this.expectedVersion}`
  }
}
