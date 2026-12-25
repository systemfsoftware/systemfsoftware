import type { Node } from 'oxc-parser'
import type { Rule } from '../rule.js'
import type { Finding, RuleId } from '../types.js'
import { makeDecisionDeclarationChecker, makeNamespaceDecisionChecker } from './decision-origins.js'
import { makeDecisionContext } from './decision-references.js'
import { checkWholeAnswers } from './whole-answer-checks.js'

export const wholeAnswerRule: Rule = {
  id: 'whole-answer',
  check(context) {
    const findings: Finding[] = []
    const isDecisionDeclaration = makeDecisionDeclarationChecker(context.project)
    const namespaceHoldsDecision = makeNamespaceDecisionChecker(context.project, isDecisionDeclaration)
    for (const model of context.files) {
      const file = context.project.relativeOf(model.file)
      const report = (node: Node, rule: RuleId, found: string, fix: string): void => {
        const position = model.positionAt(node.start)
        findings.push({ file, line: position.line, column: position.column, rule, found, fix })
      }
      const useContext = makeDecisionContext(
        context.project,
        model,
        isDecisionDeclaration,
        namespaceHoldsDecision,
        report,
      )
      checkWholeAnswers(useContext)
    }
    return findings
  },
}
