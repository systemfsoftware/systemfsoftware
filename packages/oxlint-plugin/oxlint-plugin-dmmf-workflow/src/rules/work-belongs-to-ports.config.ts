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

export const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'global', 'window', 'self'])

export const RUN_EXPECTED = 'one NodeRuntime.runMain at the edge of the program' as const
export const RUN_ACTUAL =
  'an Effect started by hand, which a caller can loop, race or forget outside the machine' as const
export const RUN_FIX = 'return the Effect, and give the finished program to NodeRuntime.runMain' as const

export const WORK_EXPECTED =
  'outside work and waiting inside the layer of a Machine.Service class (`X.layer({ ... })`) in a file that uses Machine' as const
export const WORK_ACTUAL =
  'outside work or a wait that a Machine.Service does not perform in a file that uses Machine, where the machine cannot see it, time it out or cancel it' as const
export const WORK_FIX =
  'in a file that uses Machine, move the fetch or Effect work into the implementation passed to X.layer({ ... }) on a Machine.Service class, and call that service from the machine' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'In a file that uses Machine, outside work and waiting happen only inside the layer of a Machine.Service class; every production file starts Effect programs once with NodeRuntime.runMain instead of Effect.run*.',
  },
  schema: [Options],
  messages: {
    startedByHand: MESSAGE,
    workOutsideAService: MESSAGE,
  },
} as const
