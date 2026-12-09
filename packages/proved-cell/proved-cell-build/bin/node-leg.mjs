#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const [, , corePath, exportName] = process.argv
if (!corePath || !exportName) {
  process.stderr.write('usage: node-leg <core.mjs> <export>\n')
  process.exit(2)
}

const core = (await import(pathToFileURL(corePath).href)).default
const fn = core[exportName]
if (typeof fn !== 'function') {
  process.stderr.write(`node-leg: the compiled core has no export named ${exportName}\n`)
  process.exit(2)
}

const sortKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    const ordered = {}
    for (const key of Object.keys(value).sort()) ordered[key] = sortKeys(value[key])
    return ordered
  }
  return value
}

const input = readFileSync(0, 'utf8')
let out = ''
for (const raw of input.split('\n')) {
  const line = raw.trim()
  if (!line) continue
  const args = JSON.parse(line)
  out += JSON.stringify(sortKeys(fn(...args))) + '\n'
}
process.stdout.write(out)
