import { parseSync } from 'oxc-parser'

// The catalog ranges that the recommended preset's peer dependencies pin in pnpm-workspace.yaml.
const TSGO_VERSION = '^0.70.0'
const OXLINT_VERSION = '~1.93.0'

const messageOf = (cause: unknown): string =>
  cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : 'an unknown failure'

/**
 * Parses one source file, or throws one error that stops the lint run when the parser itself
 * cannot start. Syntax errors the parser reports are returned; only a parser that throws is
 * wrapped, keeping the original error as its `cause`.
 */
export const parseSource = (filename: string, sourceText: string, parse: typeof parseSync = parseSync) => {
  try {
    return parse(filename, sourceText)
  } catch (cause) {
    throw new Error(
      `oxc-parser could not start: ${messageOf(cause)}. ` +
        `Fix: install @effect/tsgo ${TSGO_VERSION} and oxlint ${OXLINT_VERSION}, ` +
        "the versions this package's peer dependencies and preset are released with, then run the install again.",
      { cause },
    )
  }
}
