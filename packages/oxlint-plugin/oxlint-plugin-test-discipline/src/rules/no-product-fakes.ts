import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { meta } from './no-product-fakes.config.js'

export type MessageIds = 'fakeApi' | 'bannedImport' | 'bannedEnvironment'

const FAKE_MEMBERS: Record<string, Record<string, true | undefined> | undefined> = {
  vi: { mock: true, doMock: true, fn: true, spyOn: true, stubGlobal: true },
  sb: { mock: true },
}

const BANNED_MODULES: Record<string, true | undefined> = { msw: true, jsdom: true, 'happy-dom': true }
const BANNED_MODULE_PREFIXES: ReadonlyArray<string> = ['msw/', '@happy-dom/']

const CONFIG_FILE = /(?:^|\/)vitest\.config\.[cm]?[jt]s$/
const BANNED_ENVIRONMENTS: Record<string, true | undefined> = { jsdom: true, 'happy-dom': true }

const memberName = (member: ESTree.MemberExpression): string | undefined => {
  if (member.computed) {
    return member.property.type === 'Literal' && typeof member.property.value === 'string'
      ? member.property.value
      : undefined
  }
  return member.property.type === 'Identifier' ? member.property.name : undefined
}

const bansModule = (source: string): boolean =>
  BANNED_MODULES[source] === true || BANNED_MODULE_PREFIXES.some((prefix) => source.startsWith(prefix))

export const noProductFakes = defineRule({
  meta,
  create(context: Context) {
    const inConfig = CONFIG_FILE.test(context.filename)
    return {
      CallExpression(node: ESTree.CallExpression) {
        const callee = node.callee
        if (callee.type !== 'MemberExpression' || callee.object.type !== 'Identifier') return
        const name = memberName(callee)
        if (name === undefined) return
        if (FAKE_MEMBERS[callee.object.name]?.[name] === true) {
          context.report({ node, messageId: 'fakeApi', data: { name: `${callee.object.name}.${name}` } })
        }
      },
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        if (bansModule(node.source.value)) {
          context.report({ node, messageId: 'bannedImport', data: { module: node.source.value } })
        }
      },
      Property(node: ESTree.ObjectProperty) {
        if (!inConfig || node.computed) return
        if (node.key.type !== 'Identifier' || node.key.name !== 'environment') return
        if (node.value.type !== 'Literal' || typeof node.value.value !== 'string') return
        if (BANNED_ENVIRONMENTS[node.value.value] === true) {
          context.report({ node: node.value, messageId: 'bannedEnvironment', data: { environment: node.value.value } })
        }
      },
    }
  },
})
