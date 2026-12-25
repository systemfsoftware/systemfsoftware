import { checkPackage, type Finding, formatFinding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))

interface ExpectedRefusal {
  readonly rule: 'decision-call' | 'opaque-hop' | 'unrelated-exports'
  readonly found: string
  readonly fix?: string
}

const EXPECTED_REFUSALS: Readonly<Record<string, ExpectedRefusal>> = {
  'src/alias-decide-member.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock.decide` is aliased as `decide`',
    fix: 'with no alias',
  },
  'src/alias-decision.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is aliased as `stockDecision`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/alias-destructure.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is destructured into a local alias',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/alias-destructure-workflow.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is aliased as `decide` by destructuring',
    fix: 'with no alias',
  },
  'src/alias-workflow-decide.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is aliased as `run`',
    fix: 'with no alias',
  },
  'src/arrow-callback.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside an arrow function callback or helper',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/class-field.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is stored in a class field',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/computed-decision.ts': {
    rule: 'opaque-hop',
    found: 'computed member access on decision `checkStock` cannot be checked',
    fix: 'checkStock.decide(command)',
  },
  'src/computed-namespace.ts': {
    rule: 'opaque-hop',
    found: 'computed member access on a module namespace',
    fix: 'import the decision directly',
  },
  'src/computed-workflow-decide.ts': {
    rule: 'opaque-hop',
    found: 'computed member access on `Workflow.decide` cannot be checked',
    fix: 'plain member name',
  },
  'src/cross-alias-decide-member.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder.decide` is aliased as `decide`',
    fix: 'with no alias',
  },
  'src/cross-alias-decision.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is aliased as `stockDecision`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-alias-destructure.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is destructured into a local alias',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-alias-workflow-decide.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is aliased as `run`',
    fix: 'with no alias',
  },
  'src/cross-arrow-callback.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside an arrow function callback or helper',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-class-field.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is stored in a class field',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-default-parameter.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is used as a default parameter',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-direct-call.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is called directly as `settleOrder(command)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-dot-decide-call.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is called as `settleOrder.decide(command)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-effect-suspend.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside `Effect.suspend`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-from-result-decide.ts': {
    rule: 'decision-call',
    found: 'Effect.fromResult(settleOrder.decide(command))',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-helper-workflow-decide.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called in helper `decideOrder`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-hop-unreadable.ts': {
    rule: 'opaque-hop',
    found: 'imported name `settleOrder` from `./cross-unreadable-barrel.js` is a decision',
    fix: 'import the decision directly',
  },
  'src/cross-unreadable-barrel.ts': {
    rule: 'opaque-hop',
    found: 're-exported name `settleOrder` from `@fixture/decision-barrel/missing` is a decision',
    fix: 'import the decision directly',
  },
  'src/cross-in-array.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is stored in an array',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-in-object.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is stored in an object',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-nested-effect-gen.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside a nested `Effect.gen`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-passed-argument.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is passed as an argument to `ship(...)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-rename-export.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is renamed to `stockDecision` on export',
    fix: 'own name `settleOrder`',
  },
  'src/cross-rename-import.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is renamed to `stockDecision` on import',
    fix: 'own name `settleOrder`',
  },
  'src/cross-returned.ts': {
    rule: 'decision-call',
    found: 'decision `settleOrder` is returned from a function',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-unnamed-effect-fn.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside an unnamed `Effect.fn`',
    fix: "named `Effect.fn('<name>')`",
  },
  // Holds no decision use: a re-export beside an export that names nothing of it.
  'src/decision-loop-right.ts': {
    rule: 'unrelated-exports',
    found: "(`* from './decision-loop-left.js'`), (`marker`)",
  },
  'src/default-parameter.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is used as a default parameter',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/direct-call.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is called directly as `checkStock(command)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/dot-decide-call.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is called as `checkStock.decide(command)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/dynamic-import-hop.ts': {
    rule: 'opaque-hop',
    found: 'dynamic import with a non-literal specifier cannot be checked for decisions',
    fix: 'string literal specifier',
  },
  'src/effect-suspend.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside `Effect.suspend`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/from-result-decide.ts': {
    rule: 'decision-call',
    found: 'Effect.fromResult(checkStock.decide(command))',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/helper-workflow-decide.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called in helper `decideOrder`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/hop-unreadable.ts': {
    rule: 'opaque-hop',
    found: 'imported name `checkStock` from `./unreadable-barrel.js` is a decision',
    fix: 'import the decision directly',
  },
  'src/in-array.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is stored in an array',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/in-object.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is stored in an object',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/nested-effect-gen.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside a nested `Effect.gen`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/passed-argument.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is passed as an argument to `ship(...)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/rename-export.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is renamed to `stockDecision` on export',
    fix: 'own name `checkStock`',
  },
  'src/rename-import.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is renamed to `stockDecision` on import',
    fix: 'own name `checkStock`',
  },
  'src/rest-namespace-decision.ts': {
    rule: 'opaque-hop',
    found: 'cannot tell whether rest binding `rest` holds a decision',
    fix: 'destructure the decision by its own name',
  },
  'src/returned.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is returned from a function',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/unreadable-barrel.ts': {
    rule: 'opaque-hop',
    found: 're-export from `./nowhere.js` is a decision',
    fix: 'import the decision directly',
  },
  'src/unnamed-effect-fn.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` is called inside an unnamed `Effect.fn`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/wrong-argument.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is passed to `Workflow.decide(...)` as argument 2 instead of the first',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/make-assigned-later.ts': {
    rule: 'decision-call',
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-class-field.ts': {
    rule: 'decision-call',
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-factory.ts': {
    rule: 'decision-call',
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-inline.ts': {
    rule: 'decision-call',
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-object.ts': {
    rule: 'decision-call',
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/namespace-passed.ts': {
    rule: 'opaque-hop',
    found: 'module namespace `wf` holds a decision and is used as a value',
    fix: 'import the decision directly',
  },
  'src/namespace-spread.ts': {
    rule: 'opaque-hop',
    found: 'module namespace `wf` holds a decision and is used as a value',
    fix: 'import the decision directly',
  },
  'src/namespace-values.ts': {
    rule: 'opaque-hop',
    found: 'module namespace `wf` holds a decision and is used as a value',
    fix: 'import the decision directly',
  },
  'src/opaque-helper.ts': {
    rule: 'decision-call',
    found: '`Workflow.decide` first argument `w` is not a known decision',
    fix: 'pass a decision declared as `const name = Workflow.make(...)`',
  },
  'src/workflow-type-annotation.ts': {
    rule: 'decision-call',
    found:
      '`MadeWorkflow` is a workflow type that cannot be named in an annotation outside `@systemfsoftware/effect-machine`',
    fix: 'use the decision value returned by `Workflow.make(...)`',
  },
  'tests/decision.helper.ts': {
    rule: 'decision-call',
    found: 'decision `checkStock` is called as `checkStock.decide(command)`',
    fix: 'move `checkStock.decide(command)` into a test file named `*.test.ts` or `*.spec.ts`',
  },
}

const SUPPORT_FILES: readonly string[] = ['src/stock.workflow.ts']

it('accepts the three allowed decision shapes, several outcomes with helpers, two decisions and test files', () => {
  const result = checkPackage({ rootDir: fixture('check-decision-accepted') })
  expect(result.files).toBe(13)
  // No decision finding. These three files do hold unrelated exports.
  expect(result.findings.map((finding) => [finding.file, finding.rule, finding.found.split('other: ')[1]])).toEqual([
    ['src/cycle-left.ts', 'unrelated-exports', "(`* from './cycle-right.js'`), (`left`)"],
    ['src/cycle-right.ts', 'unrelated-exports', "(`* from './cycle-left.js'`), (`right`)"],
    ['src/type-query.ts', 'unrelated-exports', '(`PriceDecision`), (`SettleDecision`)'],
  ])
})

it('refuses every planted decision use with its file, call and fix', () => {
  const result = checkPackage({ rootDir: fixture('check-decision-refused') })
  expect(result.ok).toBe(false)
  expect(result.files).toBe(65)
  const byFile = new Map<string, readonly Finding[]>()
  for (const finding of result.findings) {
    const list = byFile.get(finding.file) ?? []
    byFile.set(finding.file, [...list, finding])
  }
  expect([...byFile.keys()].sort()).toEqual(Object.keys(EXPECTED_REFUSALS).sort())
  for (const [file, expected] of Object.entries(EXPECTED_REFUSALS)) {
    const findings = byFile.get(file) ?? []
    const matching = findings.filter((finding) =>
      finding.rule === expected.rule &&
      finding.found.includes(expected.found) &&
      finding.fix.includes(expected.fix ?? '')
    )
    expect(matching).toHaveLength(1)
    const finding = matching[0]
    if (finding === undefined) throw new Error(`no finding for ${file}`)
    const formatted = formatFinding(finding)
    expect(formatted).toMatch(
      new RegExp(`^${file.replaceAll('.', '\\.')}:\\d+:\\d+ \\[${expected.rule}\\] found: .+\\. fix: .+\\.$`),
    )
  }
})

it('passes the refused package when only the first rule is considered', () => {
  const result = checkPackage({ rootDir: fixture('check-decision-refused') })
  expect(result.findings.some((finding) => finding.rule === 'one-boundary')).toBe(false)
})

it('reports no decision finding on support files holding a decision definition or unreadable re-export', () => {
  const result = checkPackage({ rootDir: fixture('check-decision-refused') })
  for (const file of SUPPORT_FILES) {
    expect(result.findings.filter((finding) => finding.file === file)).toEqual([])
  }
})
