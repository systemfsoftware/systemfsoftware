import { next } from './counter.js'

Reflect.set(globalThis, '__decisionSandboxRun', next)
