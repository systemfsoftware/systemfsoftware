import { Effect, Equal, Layer, Option } from 'effect'
import { type ProcessId, type ProcessSnapshot, StoreVersion, type VersionedProcessSnapshot } from './ProcessSnapshot.js'
import { type CompareAndSwap, ProcessStore, StaleSnapshot } from './ProcessStore.js'

const sameCommittedOperation = (current: ProcessSnapshot, next: ProcessSnapshot): boolean =>
  current.phase === 'committed' && current.operationKey === next.operationKey

const duplicateCommitted = (current: VersionedProcessSnapshot, next: ProcessSnapshot): boolean =>
  sameCommittedOperation(current.snapshot, next) && next.phase === 'committed'

const duplicateVersion = (
  current: VersionedProcessSnapshot | undefined,
  next: ProcessSnapshot,
): Option.Option<StoreVersion> =>
  Option.fromNullishOr(current).pipe(
    Option.filter((entry) => duplicateCommitted(entry, next)),
    Option.map((entry) => entry.version),
  )

const currentVersion = (current: VersionedProcessSnapshot | undefined): number =>
  current === undefined ? 0 : current.version

const replace = (
  entries: Map<ProcessId, VersionedProcessSnapshot>,
  input: CompareAndSwap,
  current: VersionedProcessSnapshot | undefined,
): Effect.Effect<StoreVersion> => {
  const version = StoreVersion.make(currentVersion(current) + 1)
  entries.set(input.processId, { version, snapshot: input.snapshot })
  return Effect.succeed(version)
}

const compareAndWrite = (
  entries: Map<ProcessId, VersionedProcessSnapshot>,
  input: CompareAndSwap,
  current: VersionedProcessSnapshot | undefined,
): Effect.Effect<StoreVersion, StaleSnapshot> => {
  const actual = Option.fromNullishOr(current).pipe(Option.map((entry) => entry.version))
  if (!Equal.equals(input.expected, actual)) {
    return Effect.fail(StaleSnapshot.make({
      processId: input.processId,
      operationKey: input.snapshot.operationKey,
      expected: input.expected,
      actual,
    }))
  }
  return replace(entries, input, current)
}

const write = (
  entries: Map<ProcessId, VersionedProcessSnapshot>,
  input: CompareAndSwap,
): Effect.Effect<StoreVersion, StaleSnapshot> => {
  const current = entries.get(input.processId)
  return Option.match(duplicateVersion(current, input.snapshot), {
    onNone: () => compareAndWrite(entries, input, current),
    onSome: Effect.succeed,
  })
}

export const layer = Layer.sync(ProcessStore, () => {
  const entries = new Map<ProcessId, VersionedProcessSnapshot>()
  return {
    read: (processId) => Effect.sync(() => Option.fromNullishOr(entries.get(processId))),
    compareAndSwap: (input) => Effect.suspend(() => write(entries, input)),
  }
})
