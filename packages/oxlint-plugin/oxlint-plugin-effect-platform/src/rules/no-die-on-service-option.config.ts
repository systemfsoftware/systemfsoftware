/** The read whose absent branch the rule judges. */
export const SERVICE_OPTION_MODULE = 'Effect/serviceOption' as const

/** The mappers that apply a handler to an effect's success value. */
export const MAPPER_MODULES: ReadonlySet<string> = new Set([
  'Effect/map',
  'Effect/flatMap',
  'Effect/andThen',
])

/** The left-to-right pipelines whose arguments continue the effect chain. */
export const PIPE_MODULES: ReadonlySet<string> = new Set([
  'Effect/pipe',
  'Function/pipe',
  'pipe',
])

/** The member that continues a chain on the value itself. */
export const PIPE_MEMBER = 'pipe' as const

/** Option consumers that hand the Option to a generator the rule judges. */
export const MATCH_MODULE = 'Option/match' as const
export const OPTION_MAP_MODULE = 'Option/map' as const
export const GET_OR_ELSE_MODULE = 'Option/getOrElse' as const

/** Option consumers that are themselves a defect on absence. */
export const THROWING_CONSUMER_MODULES: ReadonlySet<string> = new Set([
  'Option/getOrThrow',
  'Option/getOrThrowWith',
])

/** The predicates that narrow a bound Option to one side. */
export const NARROWER_MODULES: ReadonlySet<string> = new Set([
  'Option/isNone',
  'Option/isSome',
])

/** The failure-to-option conversion whose typed failure becomes a defect under `orDie`. */
export const FROM_OPTION_MODULE = 'Effect/fromOption' as const

/** The defect sinks. */
export const DIE_MODULE = 'Effect/die' as const
export const FAIL_CAUSE_MODULE = 'Effect/failCause' as const
export const CAUSE_DIE_MODULE = 'Cause/die' as const
export const OR_DIE_MODULE = 'Effect/orDie' as const

/** The generators that run as part of the branch that contains them. */
export const GEN_MODULE = 'Effect/gen' as const
export const FN_MODULE = 'Effect/fn' as const

export const DEFECT_ON_NONE_MESSAGE =
  'A defect on a missing service is forbidden. Expected: {{tag}} in the requirement type, or a fallback, a skip or Effect.fail on None. Actual: {{read}} reaches {{sink}} on None. Fix: {{fix}}.' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'An `Effect.serviceOption` read that reaches a defect while its own Option is None. The rule follows the read to its None branch — the `onNone` handler of `Option.match`, the fallback of `Option.getOrElse`, `Option.getOrThrow`/`Option.getOrThrowWith` themselves, the None side of an `Option.isNone`/`Option.isSome` narrowing, and `Effect.orDie` over any `Effect.fromOption` of the read — through `Effect.map`, `Effect.flatMap`, `Effect.andThen`, `.pipe`, a bound `yield*` value, or an inline `yield*` argument. Sinks are `Effect.die`, `Effect.failCause(Cause.die(...))`, `throw`, and the throwing Option getters, resolved by import origin so aliased, namespaced and named imports agree. Optional reads that fall back, skip, or fail with a typed error pass with no annotation. Gaps and examples: the README.',
  },
  schema: [],
  messages: {
    defectOnNone: DEFECT_ON_NONE_MESSAGE,
  },
} as const
