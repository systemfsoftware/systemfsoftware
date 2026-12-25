import type { ModuleModel } from '../model.js'
import type { TopDeclaration } from '../module-declarations.js'
import type { Rule } from '../rule.js'
import type { Finding } from '../types.js'

const LINE_LIMIT = 300

const thingOf = (declaration: TopDeclaration): string => `${declaration.kind} \`${declaration.name}\``

const FILE_PARTS_FIX = 'take the parts of this file that stand on their own out into files named for what they do, ' +
  'and never cut it into numbered parts'

const fixFor = (model: ModuleModel): string => {
  const [first, second] = model.topDeclarations
  if (first === undefined) return FILE_PARTS_FIX
  if (second === undefined) {
    return `take the parts of ${thingOf(first)} that stand on their own out of it, each into a file ` +
      'named for what it does, and never cut it into numbered parts'
  }
  const declaration = model.topDeclarations.find((candidate) => candidate.exported) ?? first
  return `move ${thingOf(declaration)}, with its own exports, to a file named for it, ` +
    'and never cut it into numbered parts'
}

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
        fix: fixFor(model),
      })
    }
    return findings
  },
}
