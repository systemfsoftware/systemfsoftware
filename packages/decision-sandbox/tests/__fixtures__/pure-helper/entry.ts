import { addOne } from './helper.js'

const run = (): number => addOne(41)

Reflect.set(globalThis, '__decisionSandboxRun', run)
