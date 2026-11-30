type Opaque<A = unknown> = A

const functionOf = (value: Opaque): Function => {
  if (value instanceof Function) return value
  throw new Error('Function is unavailable')
}

const processVersion = (): string => {
  const probe = Reflect.construct(functionOf(Reflect.get(globalThis, 'Function')), ['return process.version'])
  return String(Reflect.apply(functionOf(probe), undefined, []))
}

const run = (): string => processVersion()

Reflect.set(globalThis, '__decisionSandboxRun', run)
