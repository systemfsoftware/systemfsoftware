# @systemfsoftware/effect-process

Run durable XState processes with Effect services, scoped actor cleanup, compare-and-swap snapshots, and intent-first recovery. The archived `@xstate/effect` actor integration is owned locally in this package; there is no runtime dependency on that archived package.

## Actors

`Process.createEffectLogic` adapts an Effect to XState while retaining its requirement channel. `Process.make` starts or restores it inside an Effect scope. `Actor.layer`, `Actor.send`, and `Actor.join` expose hosted lifecycle operations without native Promise or timer fallbacks.

Restored timers use the persisted original deadline under the caller's Effect clock, including `TestClock`.

## Durable operations

`Process.run` records intent before executing the external Effect. A duplicate operation key returns its committed outcome. A snapshot belonging to another operation, schema version, or machine version fails with `SnapshotMismatch` instead of reusing or overwriting it.

A crash after the external effect and before its committed write produces `Unknown`; the operation is never blindly repeated. Supply `reconcile` to consult the external system by the same stable operation key and commit either `Reconciled` or `Unresolved`.

Stores implement `ProcessStoreContract.read` and `compareAndSwap`. `MemoryProcessStore` provides the same CAS contract for local and contract tests.

Both `effect` and `xstate` are peer dependencies.
