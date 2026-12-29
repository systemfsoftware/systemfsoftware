import { parseSync } from 'oxc-parser'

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
        'Fix: install the @effect/tsgo and oxlint versions that @systemfsoftware/oxlint-config-recommended lists as peer dependencies, then run the install again.',
      { cause },
    )
  }
}
