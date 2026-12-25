import type { Rule } from '../rule.js'
import type { Finding } from '../types.js'
import { makeDecisionDeclarationChecker, makeNamespaceDecisionChecker } from './decision-origins.js'
import { checkModel } from './decision-references.js'

export const decisionCallRule: Rule = {
  id: 'decision-call',
  check(context) {
    const findings: Finding[] = []
    const isDecisionDeclaration = makeDecisionDeclarationChecker(context.project)
    const namespaceHoldsDecision = makeNamespaceDecisionChecker(context.project, isDecisionDeclaration)
    for (const model of context.files) {
      checkModel(context.project, model, isDecisionDeclaration, namespaceHoldsDecision, findings)
    }
    return findings
  },
}
