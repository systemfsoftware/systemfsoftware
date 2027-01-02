// What the compiled Core.bend takes and gives. A count is a whole number below 2^48.

export type List<A> = { readonly $: 'Nil' } | { readonly $: 'Con'; readonly head: A; readonly tail: List<A> }

export interface Turn {
  readonly $: 'Turn'
  readonly id: string
  readonly tries: number
}

export interface Held {
  readonly $: 'Held'
  readonly answered: List<string>
  readonly waiting: List<Turn>
}

export interface Seen {
  readonly $: 'Seen'
  readonly read: number
  readonly now: number
}

export interface Batch {
  readonly $: 'Batch'
  readonly id: string
  readonly seen: List<Seen>
  readonly causes: List<string>
}

export type Outcome = { readonly $: 'Saved'; readonly held: Held } | { readonly $: 'Stale' } | { readonly $: 'Clash' }

declare const core: {
  readonly settle: (this: void, held: Held, batch: Batch) => Outcome
  readonly take: (this: void, held: Held, id: string, seen: number, next: number) => Outcome
}

export default core
