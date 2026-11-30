type Opaque<A = unknown> = A

const functionOf = (value: Opaque): Function => {
  if (value instanceof Function) return value
  throw new Error('Function is unavailable')
}

const isoAtEpoch = (): string => {
  const date = Reflect.construct(functionOf(Reflect.get(globalThis, 'Date')), [0])
  const iso = Reflect.get(date, 'toISOString')
  return String(Reflect.apply(functionOf(iso), date, []))
}

const run = (): string => isoAtEpoch()

Reflect.set(globalThis, '__decisionSandboxRun', run)
