#!/usr/bin/env node
import { runCli } from './cli.js'

type Opaque<A = unknown> = A

const io = {
  write: (text: string): void => {
    process.stdout.write(text)
  },
}

const failed = (error: Opaque): void => {
  process.stderr.write(`${error instanceof Error ? error.message : 'the CLI failed'}\n`)
  process.exitCode = 1
}

void runCli(process.argv.slice(2), io).then((status) => {
  process.exitCode = status
}, failed)
