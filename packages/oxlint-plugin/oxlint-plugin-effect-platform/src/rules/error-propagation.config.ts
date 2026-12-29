/** Effect exports that raise a defect instead of returning a typed error. */
export const DEFECT_EXPORTS: ReadonlySet<string> = new Set([
  'Effect/die',
  'Effect/dieMessage',
  'Effect/dieSync',
  'Effect/orDie',
  'Effect/orDieSync',
  'Effect/orDieWith',
  'Effect/orDieWithSync',
  'Stream/die',
  'Stream/orDie',
  'Stream/orDieWith',
  'Layer/orDie',
  'Layer/orDieWith',
  'Cause/die',
  'Channel/die',
  'Channel/orDie',
  'Sink/die',
  'Deferred/die',
  'Deferred/dieSync',
  'Exit/die',
  'Cell/die',
  'Cell/orDie',
])

/** Effect exports that force an answer out of Option, Result, Exit or Schema. */
export const FORCED_ANSWER_EXPORTS: ReadonlySet<string> = new Set([
  'Option/getOrThrow',
  'Option/getOrThrowWith',
  'Result/getOrThrow',
  'Result/getOrThrowWith',
  'Exit/getOrThrow',
  'Exit/getOrThrowWith',
  'UndefinedOr/getOrThrow',
  'UndefinedOr/getOrThrowWith',
  'AsyncResult/getOrThrow',
  'reactivity/AsyncResult/getOrThrow',
  'SemVer/parseUnsafe',
  'SemVer/fromInputUnsafe',
  'SemVerRange/parseUnsafe',
  'SemVerRange/fromInputUnsafe',
  'Schema/decodeSync',
  'Schema/decodeUnknownSync',
  'Schema/encodeSync',
  'Schema/encodeUnknownSync',
])

/** Effect callbacks that receive the caught error or cause. */
export const LOST_CAUSE_CALLBACK_EXPORTS: ReadonlySet<string> = new Set([
  'Effect/catch',
  'Effect/catchCause',
  'Effect/catchCauseFilter',
  'Effect/catchCauseIf',
  'Effect/catchDefect',
  'Effect/catchEager',
  'Effect/catchFilter',
  'Effect/catchIf',
  'Effect/mapError',
  'Effect/mapErrorEager',
  'Effect/onError',
  'Effect/onErrorFilter',
  'Effect/onErrorIf',
  'Effect/tapCause',
  'Effect/tapCauseFilter',
  'Effect/tapCauseIf',
  'Effect/tapError',
  'Effect/tapErrorTag',
])

/** Effect exports that turn a failure into success without reporting it. */
export const LOST_CAUSE_SWALLOW_EXPORTS: ReadonlySet<string> = new Set([
  'Effect/ignore',
  'Effect/orElseSucceed',
  'Effect/option',
])

export const ERROR_LINE_QUESTION =
  'can this failure happen while our own code has no bug (network, storage, stored data, input, configuration, a missing binding)?' as const

export const UNDECLARED_DEFECT_MESSAGE =
  'Found {{found}}. Ask: {{question}} If yes, return it as a typed error with Effect.fail(new <BoundaryError>({ cause })) or Failure.wrap(...). If no, the invariant is broken: call Failure.die(new <DefectClass>({ ... })).' as const

export const FORCED_ANSWER_MESSAGE =
  "Found {{found}}. Ask: {{question}} If yes, {{typedCall}}. If no, a fixed literal of our own at module level is built with the schema's make: {{literalCall}}. Call Failure.die(new <DefectClass>({ ... })) only for a broken invariant." as const

export const LOST_CAUSE_MESSAGE =
  'Found {{found}}. Ask: {{question}} If yes, {{typedCall}}. If no, call Failure.die(new <DefectClass>({ ... })).' as const

export const metaNoUndeclaredDefect = {
  type: 'problem',
  docs: {
    description:
      'Only Failure.die raises a defect: Effect.die, Effect.orDie and their siblings in Effect modules, and throw inside Effect code, are refused.',
  },
  schema: [],
  messages: {
    undeclaredDefect: UNDECLARED_DEFECT_MESSAGE,
  },
} as const

export const metaNoForcedAnswer = {
  type: 'problem',
  docs: {
    description:
      "Forcing an answer out of Option, Result, Exit or Schema is refused: handle both cases, return a typed error, or build a fixed literal with the schema's make.",
  },
  schema: [],
  messages: {
    forcedAnswer: FORCED_ANSWER_MESSAGE,
  },
} as const

export const metaNoLostCause = {
  type: 'problem',
  docs: {
    description:
      "Error callbacks must take and use the caught failure, and failures must not be swallowed without reporting: wrap with Failure.wrap, report with Failure.bestEffort('operation')(effect), or decide a known error with Effect.catchTag.",
  },
  schema: [],
  messages: {
    lostCause: LOST_CAUSE_MESSAGE,
  },
} as const
