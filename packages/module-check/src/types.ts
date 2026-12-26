export type RuleId =
  | 'one-boundary'
  | 'decision-call'
  | 'whole-answer'
  | 'unrelated-exports'
  | 'single-reader-shape'
  | 'opaque-hop'
  | 'unparseable-file'
  | 'empty-corpus'
  | 'config'

export interface Finding {
  readonly file: string
  readonly line: number
  readonly column: number
  readonly rule: RuleId
  readonly found: string
  readonly fix: string
}

export interface CheckOptions {
  readonly rootDir: string
  readonly tsconfigPath?: string
}

export interface CheckResult {
  readonly ok: boolean
  readonly files: number
  readonly findings: readonly Finding[]
}

const sentence = (text: string): string => text.trim().replace(/\.+$/, '')

/**
 * The one line a person reads: where it is, which rule refused it, what was found and the split to make.
 */
export const formatFinding = (finding: Finding): string =>
  `${finding.file}:${String(finding.line)}:${String(finding.column)} [${finding.rule}] found: ${
    sentence(finding.found)
  }. fix: ${sentence(finding.fix)}.`
