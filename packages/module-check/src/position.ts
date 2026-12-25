export interface Position {
  readonly line: number
  readonly column: number
}

export const lineStartsOf = (text: string): readonly number[] => {
  const starts = [0]
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') starts.push(index + 1)
  }
  return starts
}

export const positionAt = (starts: readonly number[], offset: number): Position => {
  const clamped = Math.max(0, offset)
  let low = 0
  let high = starts.length - 1
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if ((starts[mid] ?? 0) <= clamped) low = mid
    else high = mid - 1
  }
  return { line: low + 1, column: clamped - (starts[low] ?? 0) + 1 }
}
