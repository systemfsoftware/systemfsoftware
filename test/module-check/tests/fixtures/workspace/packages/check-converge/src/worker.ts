import type { WorkerMessage } from './worker.types.js'

export const send = (message: WorkerMessage): string => message.body
