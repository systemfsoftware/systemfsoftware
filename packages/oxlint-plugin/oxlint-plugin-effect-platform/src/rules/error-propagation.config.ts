/** Effect exports that raise a defect instead of returning a typed error. */
export const DEFECT_EXPORTS: ReadonlySet<string> = new Set([
  'Effect/die',
  'Effect/orDie',
  'Stream/die',
  'Stream/orDie',
  'Layer/orDie',
  'Cause/die',
  'Channel/die',
  'Channel/orDie',
  'Sink/die',
  'Deferred/die',
  'Deferred/dieSync',
  'Exit/die',
])

/** Effect exports that force an answer out of Option, Result, UndefinedOr or Schema. */
export const FORCED_ANSWER_EXPORTS: ReadonlySet<string> = new Set([
  'ByteSize/fromInputUnsafe',
  'Cron/parseUnsafe',
  'Duration/fromInputUnsafe',
  'Option/getOrThrow',
  'Option/getOrThrowWith',
  'Result/getOrThrow',
  'Result/getOrThrowWith',
  'UndefinedOr/getOrThrow',
  'UndefinedOr/getOrThrowWith',
  'reactivity/AsyncResult/getOrThrow',
  'SemVer/parseUnsafe',
  'SemVer/fromInputUnsafe',
  'SemVerRange/parseUnsafe',
  'SemVerRange/fromInputUnsafe',
  'Schema/decodeSync',
  'Schema/decodeUnknownSync',
  'Schema/encodeSync',
  'Schema/encodeUnknownSync',
  'SchemaParser/decodeSync',
  'SchemaParser/decodeUnknownSync',
  'SchemaParser/encodeSync',
  'SchemaParser/encodeUnknownSync',
  'encoding/SchemaBinary/encodeUnknownSync',
  'net/IpInterface/fromInputUnsafe',
  'net/IpNetwork/fromInputUnsafe',
])

/** Effect callbacks that receive the caught error or cause. */
export const LOST_CAUSE_CALLBACK_EXPORTS: ReadonlySet<string> = new Set([
  'Channel/catch',
  'Channel/catchCause',
  'Channel/catchCauseFilter',
  'Channel/catchCauseIf',
  'Channel/catchDefect',
  'Channel/catchFilter',
  'Channel/catchIf',
  'Channel/mapError',
  'Channel/onError',
  'Channel/tapCause',
  'Channel/tapError',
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
  'Exit/mapError',
  'http/HttpClient/catch',
  'http/HttpClient/tapError',
  'Layer/catch',
  'Layer/catchCause',
  'Layer/tapCause',
  'Layer/tapError',
  'Result/mapError',
  'Schema/catchDecoding',
  'Schema/catchDecodingWithContext',
  'Schema/catchEncoding',
  'Schema/catchEncodingWithContext',
  'Sink/catch',
  'Sink/catchCause',
  'Sink/mapError',
  'Stream/catch',
  'Stream/catchCause',
  'Stream/catchCauseFilter',
  'Stream/catchCauseIf',
  'Stream/catchDefect',
  'Stream/catchFilter',
  'Stream/catchIf',
  'Stream/mapError',
  'Stream/onError',
  'Stream/tapCause',
  'Stream/tapError',
  'Stream/tapErrorTag',
])

/** Effect exports that turn a failure into success without reporting it. */
export const LOST_CAUSE_SWALLOW_EXPORTS: ReadonlySet<string> = new Set([
  'Effect/ignore',
  'Effect/ignoreCause',
  'Effect/orElseSucceed',
  'Effect/option',
])

export const ERROR_LINE_QUESTION =
  'can this failure happen while our own code has no bug (network, storage, stored data, input, configuration, a missing binding)?' as const

export const UNDECLARED_DEFECT_MESSAGE =
  "Found {{found}}. Ask: {{question}} If yes, return it as a typed error with Effect.fail(new <BoundaryError>({ cause })) or Failure.wrap(...). If no, the invariant is broken: call Failure.die(new <DefectClass>({ message: '...' }))." as const

export const FORCED_ANSWER_MESSAGE =
  "Found {{found}}. Ask: {{question}} If yes, {{typedCall}}. If no, a fixed literal of our own at module level is built with the schema's make: {{literalCall}}. Call Failure.die(new <DefectClass>({ message: '...' })) only for a broken invariant." as const

export const LOST_CAUSE_MESSAGE =
  "Found {{found}}. Ask: {{question}} If yes, {{typedCall}}. If no, call Failure.die(new <DefectClass>({ message: '...' }))." as const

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
      "Forcing an answer out of Option, Result, UndefinedOr or Schema is refused: handle both cases, return a typed error, or build a fixed literal with the schema's make.",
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
