import type { Node } from 'oxc-parser'
import type { ModuleModel } from '../model.js'
import type { Project } from '../project.js'
import type { RuleId } from '../types.js'
import { isDecisionValueOrigin, originOfImportedName } from './decision-origins.js'
import { isDecideFnOrigin } from './decision-syntax.js'

export const checkRenames = (
  project: Project,
  model: ModuleModel,
  isDecisionDeclaration: (file: string, declaration: Node) => boolean,
  report: (node: Node, rule: RuleId, found: string, fix: string) => void,
): void => {
  for (const binding of model.imports) {
    if (binding.importKind !== 'named') continue
    const importedName = binding.importedName
    if (importedName === null || importedName === binding.localName) continue
    const origin = originOfImportedName(project, model, binding.source, importedName)
    if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
      const name = origin.kind === 'declaration' ? origin.name : importedName
      report(
        binding.node,
        'decision-call',
        `decision \`${name}\` is renamed to \`${binding.localName}\` on import`,
        `import it under its own name \`${name}\` so every reference stays uniform`,
      )
      continue
    }
    if (isDecideFnOrigin(origin)) {
      report(
        binding.node,
        'decision-call',
        `\`Workflow.decide\` is renamed to \`${binding.localName}\` on import`,
        "call `yield* Workflow.decide(decision, command)` directly in the body of a named `Effect.fn('<name>')` with no alias",
      )
    }
  }

  for (const entry of model.exports) {
    if (entry.kind === 'star' || entry.kind === 'namespace') continue
    const localName = entry.kind === 'local' ? entry.localName : entry.importedName
    if (entry.exportedName === localName) continue
    const origin = model.resolveExportOrigin(entry.exportedName)
    if (isDecisionValueOrigin(origin, isDecisionDeclaration)) {
      const name = origin.kind === 'declaration' ? origin.name : localName
      report(
        entry.node,
        'decision-call',
        `decision \`${name}\` is renamed to \`${entry.exportedName}\` on export`,
        `re-export it under its own name \`${name}\``,
      )
      continue
    }
    if (isDecideFnOrigin(origin)) {
      report(
        entry.node,
        'decision-call',
        `\`Workflow.decide\` is renamed to \`${entry.exportedName}\` on export`,
        're-export it under its own name or call `yield* Workflow.decide(decision, command)` directly',
      )
    }
  }
}
