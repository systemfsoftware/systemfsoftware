import { readFileSync } from 'fs'

const run = (): string => String(readFileSync('/etc/hostname'))

Reflect.set(globalThis, '__decisionSandboxRun', run)
