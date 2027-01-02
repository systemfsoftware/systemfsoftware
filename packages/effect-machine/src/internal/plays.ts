import * as Formatter from 'effect/Formatter'
import * as Match from 'effect/Match'
import type * as Schema from 'effect/Schema'
import type { Crash } from './world.js'

/** @internal */
export interface Request {
  readonly id: string
  readonly command: Schema.Json
}

/** @internal */
export type Play =
  | {
    readonly _tag: 'Ask'
    readonly asks: Request
    readonly first?: Request | undefined
    readonly crash?: Crash | undefined
  }
  | { readonly _tag: 'Deliver'; readonly pick: number; readonly crash?: Crash | undefined }
  /** Until the next command is due, or for some hours. */
  | { readonly _tag: 'Wait'; readonly hours?: number }

const stopped = (crash: Crash | undefined) => crash === undefined ? '' : `; the worker stops ${crash} the save`

/** @internal */
export const sayPlay = Match.typeTags<Play>()({
  Ask: ({ asks, crash, first }) =>
    `ask ${Formatter.formatJson(asks.command)}${
      first === undefined ? '' : `; ${Formatter.formatJson(first.command)} is saved first`
    }${stopped(crash)}`,
  Deliver: ({ crash, pick }) =>
    `deliver ${pick === 0 ? 'the longest due command' : 'another due command'}${stopped(crash)}`,
  Wait: ({ hours }) => hours === undefined ? 'wait until a command is due' : `wait ${hours} hours`,
})

/**
 * Simpler plays that may stand in for one, simplest first.
 *
 * @internal
 */
export const simpler = Match.typeTags<Play>()({
  Ask: ({ asks, crash, first }): ReadonlyArray<ReadonlyArray<Play>> => {
    const calm: Play = { _tag: 'Ask', asks }
    return [
      ...first === undefined
        ? []
        : [[{ _tag: 'Ask' as const, asks: first }], [calm], [{ _tag: 'Ask' as const, asks: first }, calm]],
      ...crash === undefined || first !== undefined ? [] : [[calm]],
    ]
  },
  Deliver: ({ crash, pick }): ReadonlyArray<ReadonlyArray<Play>> => [
    ...crash === undefined && pick === 0 ? [] : [[{ _tag: 'Deliver' as const, pick: 0 }]],
    ...crash === undefined || pick === 0 ? [] : [[{ _tag: 'Deliver' as const, pick }]],
  ],
  Wait: (): ReadonlyArray<ReadonlyArray<Play>> => [],
})
