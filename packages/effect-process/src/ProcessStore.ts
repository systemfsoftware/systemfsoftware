import { Context, Effect, Option, Schema } from 'effect'
import {
  OperationKey,
  ProcessId,
  type ProcessSnapshot,
  StoreVersion,
  type VersionedProcessSnapshot,
} from './ProcessSnapshot.js'

export class StaleSnapshot extends Schema.TaggedError<StaleSnapshot, { readonly brand: unique symbol }>(
  '@systemfsoftware/effect-process/ProcessStore/StaleSnapshot',
)('StaleSnapshot', {
  processId: ProcessId,
  operationKey: OperationKey,
  expected: Schema.Option(StoreVersion),
  actual: Schema.Option(StoreVersion),
}) {
  override get message(): string {
    return `Stale snapshot for process "${this.processId}" and operation "${this.operationKey}"`
  }
}

export class SnapshotMismatch extends Schema.TaggedError<SnapshotMismatch, { readonly brand: unique symbol }>(
  '@systemfsoftware/effect-process/ProcessStore/SnapshotMismatch',
)('SnapshotMismatch', {
  processId: ProcessId,
  expectedOperationKey: OperationKey,
  actualOperationKey: OperationKey,
  expectedSchemaVersion: Schema.String,
  actualSchemaVersion: Schema.String,
  expectedMachineVersion: Schema.String,
  actualMachineVersion: Schema.String,
}) {
  override get message(): string {
    return `Snapshot identity mismatch for process "${this.processId}": expected operation "${this.expectedOperationKey}", found "${this.actualOperationKey}"`
  }
}

export interface CompareAndSwap {
  readonly processId: ProcessId
  readonly expected: Option.Option<StoreVersion>
  readonly snapshot: ProcessSnapshot
}

export interface ProcessStoreContract {
  readonly read: (processId: ProcessId) => Effect.Effect<Option.Option<VersionedProcessSnapshot>>
  readonly compareAndSwap: (input: CompareAndSwap) => Effect.Effect<StoreVersion, StaleSnapshot>
}

export class ProcessStore extends Context.Service<ProcessStore, ProcessStoreContract>()(
  '@systemfsoftware/effect-process/ProcessStore',
) {}
