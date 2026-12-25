import type { Comment, Hashbang } from 'oxc-parser'

interface Range {
  readonly start: number
  readonly end: number
}

const isWhitespace = (text: string, index: number): boolean => {
  const code = text.charCodeAt(index)
  if (code <= 0x20) return code === 0x20 || (code >= 0x09 && code <= 0x0d)
  return code > 0x7f && /\s/.test(text[index] ?? '')
}

/**
 * A line counts when at least one token that is not a comment stands on it.
 * Blank lines and lines holding only a comment do not count. A leading shebang is trivia, not code.
 */
export const codeLineCountOf = (
  text: string,
  lineStarts: readonly number[],
  comments: readonly Comment[],
  hashbang: Hashbang | null,
): number => {
  const ranges: Range[] = comments.map((comment) => ({ start: comment.start, end: comment.end }))
  if (hashbang !== null) ranges.push({ start: hashbang.start, end: hashbang.end })
  ranges.sort((left, right) => left.start - right.start)

  let count = 0
  let rangeIndex = 0
  for (let line = 0; line < lineStarts.length; line += 1) {
    const start = lineStarts[line] ?? 0
    const next = lineStarts[line + 1]
    const end = next === undefined ? text.length : next - 1
    let hasCode = false
    for (let index = start; index < end; index += 1) {
      while (rangeIndex < ranges.length && (ranges[rangeIndex]?.end ?? 0) <= index) rangeIndex += 1
      const range = ranges[rangeIndex]
      if (range !== undefined && range.start <= index) {
        index = range.end - 1
        continue
      }
      if (!isWhitespace(text, index)) {
        hasCode = true
        break
      }
    }
    if (hasCode) count += 1
  }
  return count
}
