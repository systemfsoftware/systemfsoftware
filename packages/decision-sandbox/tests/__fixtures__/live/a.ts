import { bValue } from './b.js'

let aLive = 0

if (import.meta.vitest !== void 0) {
  aLive = 1
}

const run = (): { readonly a: number; readonly b: number } => ({ a: aLive, b: bValue() })

Reflect.set(globalThis, '__decisionSandboxRun', run)
