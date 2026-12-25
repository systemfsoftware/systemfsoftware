import { BoundaryAnalyzer } from '../boundaries.js'
import type { Rule } from '../rule.js'
import type { Finding } from '../types.js'

export const oneBoundaryRule: Rule = {
  id: 'one-boundary',
  check(context) {
    const analyzer = new BoundaryAnalyzer(context.project)
    const findings: Finding[] = []
    for (const model of context.files) {
      const file = context.project.relativeOf(model.file)
      const scan = analyzer.boundariesOf(model)
      for (const hit of scan.opaque) {
        const position = model.positionAt(hit.node.start)
        findings.push({
          file,
          line: position.line,
          column: position.column,
          rule: 'opaque-hop',
          found: `cannot tell whether this is a boundary: ${hit.detail}`,
          fix: 'import or alias the name directly from the module that defines it, with no unreadable hop',
        })
      }
      if (scan.boundaries.length < 2) continue
      const ordered = [...scan.boundaries].sort((left, right) =>
        left.node.start - right.node.start ||
        left.kind.localeCompare(right.kind) ||
        left.name.localeCompare(right.name)
      )
      const first = ordered[0]
      const second = ordered[1]
      if (first === undefined || second === undefined) continue
      const position = model.positionAt(second.node.start)
      const listed = ordered.map((boundary) =>
        `${boundary.kind} \`${boundary.name}\` (line ${String(model.positionAt(boundary.node.start).line)})`
      ).join(', ')
      const moves = ordered.slice(1).map((boundary) => `${boundary.kind} \`${boundary.name}\``)
      const moveList = moves.length <= 1 ? (moves[0] ?? '') : `${moves.slice(0, -1).join(', ')} and ${moves.at(-1)}`
      findings.push({
        file,
        line: position.line,
        column: position.column,
        rule: 'one-boundary',
        found: `${String(ordered.length)} boundaries in one file: ${listed}`,
        fix: `keep ${first.kind} \`${first.name}\` in this file and move ${moveList} to ${
          moves.length === 1 ? 'its own file' : 'their own files'
        }`,
      })
    }
    return findings
  },
}
