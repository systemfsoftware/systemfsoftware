import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The Effect presets promise to list every diagnostic @effect/tsgo ships, each at error or off, so no rule
// falls back to an upstream default (a warning fails the exit code). A @effect/tsgo bump that adds a rule
// fails here until the preset names it.

/** The next character after `from` that is not whitespace or inside a comment. */
const nextSignificant = (text: string, from: number): string | undefined => {
  let index = from
  while (index < text.length) {
    if (/\s/.test(text[index] ?? '')) index++
    else if (text.startsWith('//', index)) {
      index = text.indexOf('\n', index) === -1
        ? text.length
        : text.indexOf('\n', index)
    } else if (text.startsWith('/*', index)) index = text.indexOf('*/', index) + 2
    else return text[index]
  }
  return undefined
}

/** Parses JSON with line and block comments and trailing commas, as tsconfig files are written. */
const parseJsonc = (text: string): unknown => {
  let out = ''
  let inString = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index] ?? ''
    if (inString) {
      out += char
      if (char === '\\') out += text[++index] ?? ''
      else if (char === '"') inString = false
    } else if (char === '"') {
      inString = true
      out += char
    } else if (text.startsWith('//', index)) {
      while (index < text.length && text[index] !== '\n') index++
      out += '\n'
    } else if (text.startsWith('/*', index)) {
      index = text.indexOf('*/', index) + 1
    } else if (char === ',' && [']', '}'].includes(nextSignificant(text, index + 1) ?? '')) {
      continue
    } else out += char
  }
  return JSON.parse(out)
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
        const rule = typeof value === 'object' && value !== null ? (value as SchemaNode) : undefined
        const ref = rule?.['$ref']
        // @effect/tsgo marks a retired rule only by starting its description with "Deprecated:".
        const description = rule?.['description']
        const deprecated = typeof description === 'string' && description.startsWith('Deprecated:')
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
    const listed = severities(preset) ?? {}
    expect({
      pluginFound: severities(preset) !== undefined,
      unlisted: shippedRules().filter((rule) => listed[rule] === undefined),
      notErrorOrOff: Object.entries(listed).filter(([, level]) => level !== 'error' && level !== 'off'),
    }).toEqual({ pluginFound: true, unlisted: [], notErrorOrOff: [] })
  })
})

it('parses comments and trailing commas without touching string contents', () => {
  expect(parseJsonc('{ /* a */ "url": "https://x//y", "s": ",]", "list": [1, 2,], // c\n }')).toEqual({
    url: 'https://x//y',
    s: ',]',
    list: [1, 2],
  })
})
