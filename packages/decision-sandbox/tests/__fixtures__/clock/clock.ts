type Opaque<A = unknown> = A

const clockNow = (): number => Number(Reflect.apply(Reflect.get(Reflect.get(globalThis, 'Date'), 'now'), undefined, []))

const run = (): number => clockNow() + 1

Reflect.set(globalThis, '__decisionSandboxRun', run)

export type { Opaque }
