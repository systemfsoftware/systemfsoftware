#!/usr/bin/env node
import { statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { checkPackage } from './checkPackage.js'
import { formatFinding } from './types.js'

const USAGE = 'usage: module-check --project <package-dir-or-tsconfig>'

interface ParsedArgs {
  readonly ok: true
  readonly project: string
}
type ArgsResult = ParsedArgs | { readonly ok: false; readonly message: string }

const parseArgs = (args: readonly string[]): ArgsResult => {
  let project: string | undefined
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? ''
    if (arg === '--project') {
      const value = args[index + 1]
      if (value === undefined) return { ok: false, message: '--project needs a path' }
      project = value
      index += 1
      continue
    }
    if (arg.startsWith('--project=')) {
      const value = arg.slice('--project='.length)
      if (value === '') return { ok: false, message: '--project needs a path' }
      project = value
      continue
    }
    return { ok: false, message: `unknown argument: ${arg}` }
  }
  return { ok: true, project: project ?? '.' }
}

const isDirectory = (path: string): boolean => {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const main = (args: readonly string[]): number => {
  const parsed = parseArgs(args)
  if (!parsed.ok) {
    process.stderr.write(`module-check: ${parsed.message}\n${USAGE}\n`)
    return 2
  }
  const target = resolve(process.cwd(), parsed.project)
  const rootDir = isFile(target) ? dirname(target) : target
  const tsconfigPath = isDirectory(target)
    ? undefined
    : isFile(target)
    ? target
    : undefined
  const result = tsconfigPath === undefined
    ? checkPackage({ rootDir })
    : checkPackage({ rootDir, tsconfigPath })
  if (result.findings.length > 0) {
    process.stdout.write(`${result.findings.map(formatFinding).join('\n')}\n`)
    const files = new Set(result.findings.map((finding) => finding.file)).size
    process.stderr.write(
      `module-check: ${String(result.findings.length)} finding(s) in ${String(files)} file(s) of ${
        String(result.files)
      } checked.\n`,
    )
    return 1
  }
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`module-check: ${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 2
}
