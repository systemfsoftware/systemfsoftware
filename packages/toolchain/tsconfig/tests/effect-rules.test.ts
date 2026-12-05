import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The Effect presets promise to list every diagnostic @effect/tsgo ships, each at error or off, so no rule
// falls back to an upstream default (a warning fails the exit code). A @effect/tsgo bump that adds a rule
// fails here until the preset names it.

/** Parses JSON with comments and trailing commas, as tsconfig files are written. */
const parseJsonc = (text: string): unknown => {
  let out = ''
  let inString = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (inString) {
      out += char
      if (char === '\\') out += text[++index] ?? ''
      else if (char === '"') inString = false
    } else if (char === '"') {
      inString = true
      out += char
    } else if (char === '/' && text[index + 1] === '/') {
      while (index < text.length && text[index] !== '\n') index++
      out += '\n'
    } else out += char
  }
  return JSON.parse(out.replace(/,(\s*[\]}])/g, '$1'))
}

interface SchemaNode {
  readonly [key: string]: unknown
}

/** Every non-deprecated rule whose severity @effect/tsgo's schema lets a tsconfig set. */
const shippedRules = (): ReadonlyArray<string> => {
  const require = createRequire(import.meta.url)
  const schemaPath = join(dirname(require.resolve('@effect/tsgo/package.json')), 'schema.json')
  const rules = new Set<string>()
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk)
    else if (typeof node === 'object' && node !== null) {
      for (const [key, value] of Object.entries(node as SchemaNode)) {
        const ref = typeof value === 'object' && value !== null ? (value as SchemaNode)['$ref'] : undefined
        const deprecated = JSON.stringify(value).toLowerCase().includes('deprecated')
        if (
          typeof ref === 'string' && ref.endsWith('SeverityDefinition') && key !== 'diagnosticSeverity' && !deprecated
        ) {
          rules.add(key)
        }
        walk(value)
      }
    }
  }
  walk(JSON.parse(readFileSync(schemaPath, 'utf8')))
  return [...rules].sort()
}

const severities = (preset: string): Readonly<Record<string, string>> => {
  const parsed = parseJsonc(readFileSync(new URL('../' + preset, import.meta.url), 'utf8')) as {
    readonly compilerOptions: {
      readonly plugins: ReadonlyArray<{ readonly diagnosticSeverity: Record<string, string> }>
    }
  }
  return parsed.compilerOptions.plugins[0]?.diagnosticSeverity ?? {}
}

describe.each(['effect.json', 'effect-entrypoint.json'])('%s', (preset) => {
  it('lists every rule @effect/tsgo ships, each at error or off', () => {
    const listed = severities(preset)
    expect({
      unlisted: shippedRules().filter((rule) => listed[rule] === undefined),
      notErrorOrOff: Object.entries(listed).filter(([, level]) => level !== 'error' && level !== 'off'),
    }).toEqual({ unlisted: [], notErrorOrOff: [] })
  })
})
