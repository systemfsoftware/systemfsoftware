const doubled = (value: number): number => value + value

let observed = 0

if (import.meta.vitest !== void 0) {
  observed = doubled(21)
}

const run = (): number => observed

Reflect.set(globalThis, '__decisionSandboxRun', run)
