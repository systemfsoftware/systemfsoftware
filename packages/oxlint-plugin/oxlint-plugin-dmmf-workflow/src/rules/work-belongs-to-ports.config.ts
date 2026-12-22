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

export const GLOBAL_OBJECTS: ReadonlySet<string> = new Set(['globalThis', 'window', 'self'])

/** The members of `Effect` and `Match` that choose a path. */
export const CHOOSING_MEMBERS: Readonly<Record<string, ReadonlySet<string>>> = {
  Effect: new Set([
    'if',
    'when',
    'filterOrFail',
    'filterOrElse',
    'filterMapOrElse',
    'filterMapOrFail',
  ]),
  Match: new Set(['when', 'whenOr', 'whenAnd', 'not', 'orElse']),
}

export const CHOOSING_SYNTAX: Readonly<Record<string, string>> = {
  IfStatement: 'if',
  ConditionalExpression: 'a ternary',
  SwitchStatement: 'switch',
  LogicalExpression: 'a logical operator',
}

export const RUN_EXPECTED = 'one NodeRuntime.runMain at the edge of the program' as const
export const RUN_ACTUAL =
  'an Effect started by hand, which a caller can loop, race or forget outside the machine' as const
export const RUN_FIX = 'return the Effect, and give the finished program to NodeRuntime.runMain' as const

export const WORK_EXPECTED =
  'outside work and waiting inside a writeLayer or a service Layer, reached through Machine.run' as const
export const WORK_ACTUAL = 'outside work or a wait that the machine cannot save, resume or cancel' as const
export const WORK_FIX =
  'declare it with Machine.write, Machine.read or Machine.timer, and let decide ask for it; a read reaches outside through a Machine.ReadOnly service' as const

export const CHOICE_EXPECTED = 'a port layer that does the work and reports what happened as a fact' as const
export const CHOICE_ACTUAL = 'a choice between outcomes inside a port, where decide never sees it' as const
export const CHOICE_FIX =
  'answer with the fact as it is, decoding it with a schema if needed, and let decide choose' as const

/** The `Effect` members that supply a service, which would hide it from the read's type. */
export const SUPPLYING_MEMBERS: ReadonlySet<string> = new Set([
  'provide',
  'provideContext',
  'provideService',
  'provideServiceEffect',
])

export const SUPPLY_EXPECTED =
  'a read whose services show in its type, where only Machine.ReadOnly ones are accepted' as const
export const SUPPLY_ACTUAL = 'a service supplied inside the read, so nothing checks that it only reads' as const
export const SUPPLY_FIX = 'leave the service in the read, and provide it to the read layer' as const

export const SIGHT_EXPECTED = 'a port function written in this file' as const
export const SIGHT_ACTUAL = 'a port function from another file, where this rule cannot see what it does' as const
export const SIGHT_FIX = 'move the function into this file, or call a service that holds the shared code' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Outside work and waiting happen in port and service layers, programs are started once by NodeRuntime.runMain, and a port layer reports facts without choosing between them.',
  },
  schema: [Options],
  messages: {
    startedByHand: MESSAGE,
    workOutsideAPort: MESSAGE,
    choiceInsideAPort: MESSAGE,
    serviceHiddenInARead: MESSAGE,
    portOutOfSight: MESSAGE,
  },
} as const
