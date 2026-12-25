import type { ModuleModel } from '../model.js'
import type { Rule } from '../rule.js'
import type { Finding } from '../types.js'

const LINE_LIMIT = 300

const thingOf = (model: ModuleModel): string | null => {
  const declaration = model.topDeclarations.find((candidate) => candidate.exported) ?? model.topDeclarations[0]
  return declaration === undefined ? null : `${declaration.kind} \`${declaration.name}\``
}

const fixFor = (thing: string | null): string =>
  `move ${
    thing ?? 'one thing the file holds'
  }, with its own exports, to a file named for it, and never cut it into numbered parts`

export const lineLimitRule: Rule = {
  id: 'line-limit',
  check(context) {
    const findings: Finding[] = []
    for (const model of context.files) {
      if (model.codeLineCount <= LINE_LIMIT) continue
      findings.push({
        file: context.project.relativeOf(model.file),
        line: 1,
        column: 1,
        rule: 'line-limit',
        found: `${String(model.codeLineCount)} lines of code, over the limit of ${String(LINE_LIMIT)}`,
        fix: fixFor(thingOf(model)),
      })
    }
    return findings
  },
}
