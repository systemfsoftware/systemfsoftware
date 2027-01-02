import type { NameText } from '../internal/name-text.schema.js'

// What the compiled Core.bend takes and gives. A count is a whole number below 2^48. An id is a `NameText`, because
// Bend compares text by whole signs, where half a surrogate pair does not equal itself.

export type List<A> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: A; readonly tail: List<A> }

export interface Turn {
  readonly $: 'Turn'
  readonly id: NameText
  readonly tries: number
}

export interface Held {
  readonly $: 'Held'
  readonly answered: List<NameText>
  readonly waiting: List<Turn>
}

export interface Seen {
  readonly $: 'Seen'
  readonly read: number
  readonly now: number
}

export interface Batch {
  readonly $: 'Batch'
  readonly id: NameText
  readonly seen: List<Seen>
  readonly causes: List<NameText>
}

export type Outcome = { readonly $: 'Saved'; readonly held: Held } | { readonly $: 'Stale' } | { readonly $: 'Clash' }

declare const core: {
  readonly settle: (this: void, held: Held, batch: Batch) => Outcome
  readonly take: (this: void, held: Held, id: NameText, seen: number, next: number) => Outcome
}

export default core
