import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { type ExportOrigin, moduleFileOf, originOfExport } from './export-origin.js'
import { basenameOf, isTestFile } from './path.js'
import { isPropCallee } from './prop-call.js'
import { type DefinitionLike, definitionOf, type GetScope, propOptionOf, unwrap } from './prop-options.js'
import {
  FOREIGN_SUBJECT_EXPECTED,
  FOREIGN_SUBJECT_FIX,
  FOREIGN_SUBJECT_NAME,
  LOCAL_SUBJECT_EXPECTED,
  LOCAL_SUBJECT_FIX,
  LOCAL_SUBJECT_NAME,
  meta,
  WORKFLOW_PROPERTY_SUFFIX,
} from './workflow-property-subject.config.js'

export type MessageIds = 'localSubject' | 'foreignSubject'

const WORKFLOW_MODULE = /\.workflow\.[cm]?[jt]sx?$/

type Verdict =
  | { readonly _tag: 'Workflow' }
  | { readonly _tag: 'Local'; readonly actual: string }
  | { readonly _tag: 'Foreign'; readonly actual: string }

const verdictOfOrigin = (origin: ExportOrigin, label: string, source: string): Verdict => {
  if (origin._tag === 'Unresolved') {
    return { _tag: 'Foreign', actual: `${label}, imported from ${source}, which the rule could not resolve` }
  }
  if (origin._tag === 'Untraceable') {
    return {
      _tag: 'Foreign',
      actual: `${label}, imported from ${source}, whose declaration the rule could not trace past ${
        basenameOf(origin.file)
      }`,
    }
  }
  if (origin._tag === 'Namespace') {
    return { _tag: 'Foreign', actual: `${label}, a namespace re-exported through ${source}` }
  }
  return WORKFLOW_MODULE.test(basenameOf(origin.file))
    ? { _tag: 'Workflow' }
    : { _tag: 'Foreign', actual: `${label}, imported from ${source} and declared in ${basenameOf(origin.file)}` }
}

const importVerdict = (
  definition: DefinitionLike,
  member: string | undefined,
  label: string,
  filename: string,
): Verdict => {
  const declaration = definition.parent
  const specifier = definition.node
  if (declaration?.type !== 'ImportDeclaration') return { _tag: 'Local', actual: `${label}, declared in the test file` }
  const source = declaration.source.value
  const file = moduleFileOf(source, filename)
  if (file === undefined) return verdictOfOrigin({ _tag: 'Unresolved', specifier: source }, label, source)
  if (specifier.type === 'ImportNamespaceSpecifier') {
    if (member === undefined) return { _tag: 'Local', actual: `${label}, a whole module namespace` }
    return verdictOfOrigin(originOfExport(file, member), label, source)
  }
  const imported = specifier.type === 'ImportSpecifier'
    ? (specifier.imported.type === 'Literal' ? String(specifier.imported.value) : specifier.imported.name)
    : 'default'
  const origin = originOfExport(file, imported)
  if (member === undefined) return verdictOfOrigin(origin, label, source)
  return origin._tag === 'Namespace'
    ? verdictOfOrigin(originOfExport(origin.file, member), label, source)
    : { _tag: 'Local', actual: `${label}, a member of an imported value` }
}

const verdictOf = (raw: ESTree.Node, getScope: GetScope, filename: string): Verdict => {
  const subject = unwrap(raw)
  const expression = subject.type === 'MemberExpression' && !subject.computed && subject.property.type === 'Identifier'
    ? { root: unwrap(subject.object), member: subject.property.name }
    : { root: subject, member: undefined }
  if (expression.root.type !== 'Identifier') {
    return { _tag: 'Local', actual: 'a subject built in the test file as an expression' }
  }
  const label = expression.member === undefined
    ? `the subject ${expression.root.name}`
    : `the subject ${expression.root.name}.${expression.member}`
  const definition = definitionOf(expression.root, getScope)
  if (definition === undefined) return { _tag: 'Local', actual: `${label}, which resolves to no declaration` }
  if (definition.type !== 'ImportBinding') return { _tag: 'Local', actual: `${label}, declared in the test file` }
  return importVerdict(definition, expression.member, label, filename)
}

const workflowOwningDecide = (subject: ESTree.Node): ESTree.Node | undefined => {
  const read = unwrap(subject)
  return read.type === 'MemberExpression' && !read.computed && read.property.type === 'Identifier' &&
      read.property.name === 'decide'
    ? read.object
    : undefined
}

const subjectVerdictOf = (subject: ESTree.Node, getScope: GetScope, filename: string): Verdict => {
  const asFunction = verdictOf(subject, getScope, filename)
  const workflow = workflowOwningDecide(subject)
  if (asFunction._tag === 'Workflow' || workflow === undefined) return asFunction
  const asWorkflow = verdictOf(workflow, getScope, filename)
  return asWorkflow._tag === 'Local' ? asFunction : asWorkflow
}

export const workflowPropertySubject = defineRule({
  meta,
  create(context: Context) {
    const basename = basenameOf(context.filename)
    if (!isTestFile(basename)) return {}
    const namedWorkflowProperty = basename.endsWith(WORKFLOW_PROPERTY_SUFFIX)
    const getScope: GetScope = (node) => context.sourceCode.getScope(node)
    const findings: Array<{ readonly node: ESTree.Node; readonly verdict: Verdict }> = []

    return {
      'CallExpression:exit'(node: ESTree.CallExpression) {
        if (!isPropCallee(node.callee)) return
        const read = propOptionOf(node, 'subject', getScope)
        if (read._tag === 'None') return
        const verdict: Verdict = read._tag === 'Unreadable'
          ? { _tag: 'Local', actual: 'a subject hidden behind a spread, a computed key or a non-literal options value' }
          : subjectVerdictOf(read.node, getScope, context.filename)
        findings.push({ node: read._tag === 'Found' ? read.node : node, verdict })
      },
      'Program:exit'() {
        const testsAWorkflow = namedWorkflowProperty || findings.some(({ verdict }) => verdict._tag === 'Workflow')
        if (!testsAWorkflow) return
        for (const { node, verdict } of findings) {
          if (verdict._tag === 'Workflow') continue
          context.report({
            node,
            messageId: verdict._tag === 'Local' ? 'localSubject' : 'foreignSubject',
            data: verdict._tag === 'Local'
              ? {
                name: LOCAL_SUBJECT_NAME,
                expected: LOCAL_SUBJECT_EXPECTED,
                actual: verdict.actual,
                fix: LOCAL_SUBJECT_FIX,
              }
              : {
                name: FOREIGN_SUBJECT_NAME,
                expected: FOREIGN_SUBJECT_EXPECTED,
                actual: verdict.actual,
                fix: FOREIGN_SUBJECT_FIX,
              },
          })
        }
      },
    }
  },
})
