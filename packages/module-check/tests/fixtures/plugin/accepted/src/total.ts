interface Line {
  readonly pence: number
}

export const totalOf = (lines: readonly Line[]): number => lines.reduce((sum, line) => sum + line.pence, 0)
