import { Context, Effect, Layer, Option, Ref, Schema } from 'effect'

/** One saved step. A store keeps the latest one for each run. */
export interface Checkpoint {
  readonly id: string
  readonly revision: number
  readonly body: string
}

/** Another process saved a step for this run first. */
export class RevisionConflict extends Schema.TaggedError<RevisionConflict, { readonly brand: unique symbol }>()(
  'RevisionConflict',
  { id: Schema.String, expected: Schema.Finite },
) {
  override get message(): string {
    return `another process saved a step for ${this.id} after revision ${this.expected}`
  }
}

/** The store could not load or save. */
export class StoreUnavailable extends Schema.TaggedError<StoreUnavailable, { readonly brand: unique symbol }>()(
  'StoreUnavailable',
  { id: Schema.String, reason: Schema.String },
) {
  override get message(): string {
    return `the store could not serve ${this.id}: ${this.reason}`
  }
}

/** The saved step belongs to another version of this machine, or cannot be read. */
export class CheckpointRefused extends Schema.TaggedError<CheckpointRefused, { readonly brand: unique symbol }>()(
  'CheckpointRefused',
  { id: Schema.String, reason: Schema.String },
) {
  override get message(): string {
    return `the saved step for ${this.id} cannot be resumed: ${this.reason}`
  }
}

/** Where a machine saves its steps. */
export class Store extends Context.Service<Store, {
  readonly load: (id: string) => Effect.Effect<Option.Option<Checkpoint>, StoreUnavailable>
  /** Must save only when the stored revision still equals `expected`; 0 means nothing is stored yet. */
  readonly save: (
    checkpoint: Checkpoint,
    expected: number,
  ) => Effect.Effect<void, RevisionConflict | StoreUnavailable>
}>()('@systemfsoftware/effect-machine/Store') {}

const revisionOf = (saved: Checkpoint | undefined): number => saved === undefined ? 0 : saved.revision

/** Keeps steps in memory, so they are lost when the process ends. */
export const memory: Layer.Layer<Store> = Layer.effect(
  Store,
  Effect.map(Ref.make<ReadonlyMap<string, Checkpoint>>(new Map()), (steps) => ({
    load: (id: string) => Effect.map(Ref.get(steps), (saved) => Option.fromUndefinedOr(saved.get(id))),
    save: (checkpoint: Checkpoint, expected: number) =>
      Effect.flatMap(
        Ref.modify(steps, (saved): readonly [boolean, ReadonlyMap<string, Checkpoint>] =>
          revisionOf(saved.get(checkpoint.id)) === expected
            ? [true, new Map([...saved, [checkpoint.id, checkpoint]])]
            : [false, saved]),
        (stored) =>
          stored ? Effect.void : Effect.fail(RevisionConflict.make({ id: checkpoint.id, expected })),
      ),
  })),
)
