const random = (): number =>
  Number(Reflect.apply(Reflect.get(Reflect.get(globalThis, 'Math'), 'random'), undefined, []))

const run = (): number => random()

Reflect.set(globalThis, '__decisionSandboxRun', run)
