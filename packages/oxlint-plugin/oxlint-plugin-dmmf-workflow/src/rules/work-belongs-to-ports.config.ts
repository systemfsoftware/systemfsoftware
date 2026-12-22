import { Schema as S } from 'effect'

const Options = S.Struct({})

const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

/** The `Effect` members that start a program by hand. */
export const RUNNER = /^run[A-Z]/u

/** The members that reach outside or wait, by module. */
export const WORK_MEMBERS: Readonly<Record<string, ReadonlySet<string>>> = {
  Effect: new Set([
    'promise',
    'tryPromise',
    'callback',
    'sleep',
    'delay',
    'forever',
    'repeat',
    'repeatOrElse',
    'retry',
    'retryOrElse',
    'schedule',
    'scheduleFrom',
    'timeout',
    'timeoutOption',
    'timeoutOrElse',
  ]),
  Stream: new Set([
    'callback',
    'debounce',
    'forever',
    'fromAsyncIterable',
    'fromEffectRepeat',
    'fromEffectSchedule',
    'fromEventListener',
    'fromIterableEffectRepeat',
    'fromReadableStream',
    'fromSchedule',
    'repeat',
    'retry',
    'schedule',
    'tick',
    'timeout',
    'timeoutOrElse',
  ]),
}

export const WORK_GLOBALS: ReadonlySet<string> = new Set(['fetch', 'setTimeout', 'setInterval'])

/**
 * `Effect` members that read or attach a context, taken from `repos/effect`'s Effect module.
 * `context` and `contextWith` read the context; the `provide*`, `setContext`, `updateContext`
 * and `updateService*` members attach or replace part of it.
 */
export const CONTEXT_MEMBERS: ReadonlySet<string> = new Set([
  'context',
  'contextWith',
  'provide',
  'provideContext',
  'setContext',
  'updateContext',
  'provideService',
  'provideServiceEffect',
  'updateService',
  'updateServiceScoped',
])

/** `Effect` forks whose fiber can outlive its parent fiber and its state's deadline. */
export const DETACHED_FORK_MEMBERS: ReadonlySet<string> = new Set(['forkDetach', 'forkIn', 'forkScoped'])

export const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'global', 'window', 'self'])

export const RUN_EXPECTED = 'one NodeRuntime.runMain at the edge of the program' as const
export const RUN_ACTUAL =
  'an Effect started by hand, which a caller can loop, race or forget outside the machine' as const
export const RUN_FIX = 'return the Effect, and give the finished program to NodeRuntime.runMain' as const

export const WORK_EXPECTED =
  'outside work and waiting inside the layer of a Machine.Service class (`X.layer({ ... })`)' as const
export const WORK_ACTUAL =
  'outside work or a wait that a Machine.Service does not perform, where the machine cannot see it, time it out or cancel it' as const
export const WORK_FIX =
  'move the fetch or Effect work into the implementation passed to X.layer({ ... }) on a Machine.Service class, and call that service from the machine' as const

export const CONTEXT_EXPECTED =
  'work that ends with the state and its deadline, using the service method directly' as const
export const CONTEXT_ACTUAL =
  'a read or attachment of the machine context inside run, which lets a service call outlive the state and its deadline' as const
export const CONTEXT_FIX =
  'call the service method directly in run; do not read or replace the context or keep an Effect that carries it' as const

export const FORK_EXPECTED = 'work bounded by the state and its deadline' as const
export const FORK_ACTUAL =
  'a detached fork inside run, which keeps running after the state ends and its deadline passes' as const
export const FORK_FIX =
  'use Effect.forkChild or structured concurrency inside run instead of Effect.forkDetach, Effect.forkIn or Effect.forkScoped' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Outside work and waiting happen only inside the layer of a Machine.Service class, programs are started once by NodeRuntime.runMain, and run does not read or attach the machine context or start a detached fork.',
  },
  schema: [Options],
  messages: {
    startedByHand: MESSAGE,
    workOutsideAService: MESSAGE,
    contextEscapesRun: MESSAGE,
    detachedFork: MESSAGE,
  },
} as const
