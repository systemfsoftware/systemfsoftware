import { Schema } from 'effect'

export const ProcessId = Schema.String.pipe(Schema.brand('ProcessId'))
export type ProcessId = typeof ProcessId.Type

export const OperationKey = Schema.String.pipe(Schema.brand('ProcessOperationKey'))
export type OperationKey = typeof OperationKey.Type

export const StoreVersion = Schema.Int.pipe(Schema.brand('ProcessStoreVersion'))
export type StoreVersion = typeof StoreVersion.Type

export const ProcessPhase = Schema.Literals(['issued', 'accepted', 'committed', 'reconciling', 'unknown'])
export type ProcessPhase = typeof ProcessPhase.Type

export const ProcessSnapshot = Schema.Struct({
  processId: ProcessId,
  operationKey: OperationKey,
  schemaVersion: Schema.String,
  machineVersion: Schema.String,
  phase: ProcessPhase,
  snapshot: Schema.Unknown,
  outcome: Schema.optional(Schema.Unknown),
  deadline: Schema.optional(Schema.Finite),
})
export type ProcessSnapshot = typeof ProcessSnapshot.Type

export const Committed = Schema.TaggedStruct('Committed', { value: Schema.Unknown })
export type Committed<A> = Omit<typeof Committed.Type, 'value'> & { readonly value: A }

export const Unknown = Schema.TaggedStruct('Unknown', { operationKey: OperationKey })
export type Unknown = typeof Unknown.Type

export const Reconciled = Schema.TaggedStruct('Reconciled', { value: Schema.Unknown })
export type Reconciled<A> = Omit<typeof Reconciled.Type, 'value'> & { readonly value: A }

export const Unresolved = Schema.TaggedStruct('Unresolved', {})
export type Unresolved = typeof Unresolved.Type

export const VersionedProcessSnapshot = Schema.Struct({
  version: StoreVersion,
  snapshot: ProcessSnapshot,
})
export type VersionedProcessSnapshot = typeof VersionedProcessSnapshot.Type
