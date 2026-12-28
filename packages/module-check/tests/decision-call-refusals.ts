interface ExpectedRefusal {
  /** `decision-call` when absent. */
  readonly rule?: 'opaque-hop' | 'unrelated-exports'
  readonly found: string
  readonly fix?: string
}

export const EXPECTED_REFUSALS: Readonly<Record<string, ExpectedRefusal>> = {
  'src/alias-decide-member.ts': {
    found: 'decision `checkStock.decide` is aliased as `decide`',
    fix: 'with no alias',
  },
  'src/alias-decision.ts': {
    found: 'decision `checkStock` is aliased as `stockDecision`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/alias-destructure.ts': {
    found: 'decision `checkStock` is destructured into a local alias',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/alias-destructure-workflow.ts': {
    found: '`Workflow.decide` is aliased as `decide` by destructuring',
    fix: 'with no alias',
  },
  'src/alias-workflow-decide.ts': {
    found: '`Workflow.decide` is aliased as `run`',
    fix: 'with no alias',
  },
  'src/arrow-callback.ts': {
    found: '`Workflow.decide` is called inside an arrow function callback or helper',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/class-field.ts': {
    found: 'decision `checkStock` is stored in a class field',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/computed-decision.ts': {
    rule: 'opaque-hop',
    found: 'computed member access on decision `checkStock` cannot be checked',
    fix: 'Workflow.decide(checkStock, command)',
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
    found: 'decision `settleOrder.decide` is aliased as `decide`',
    fix: 'with no alias',
  },
  'src/cross-alias-decision.ts': {
    found: 'decision `settleOrder` is aliased as `stockDecision`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-alias-destructure.ts': {
    found: 'decision `settleOrder` is destructured into a local alias',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-alias-workflow-decide.ts': {
    found: '`Workflow.decide` is aliased as `run`',
    fix: 'with no alias',
  },
  'src/cross-arrow-callback.ts': {
    found: '`Workflow.decide` is called inside an arrow function callback or helper',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-class-field.ts': {
    found: 'decision `settleOrder` is stored in a class field',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-default-parameter.ts': {
    found: 'decision `settleOrder` is used as a default parameter',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/subject-in-production.ts': {
    found: 'decision `settleOrder.decide` is used as a value',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/subject-of-a-helper.test.mts': {
    found: 'decision `settleOrder.decide` is used as a value',
    fix: 'settleOrder',
  },
  'src/subject-without-a-predicate.test.mts': {
    found: 'decision `settleOrder.decide` is used as a value',
    fix: 'settleOrder',
  },
  'src/subject-under-another-key.test.mts': {
    found: 'decision `settleOrder.decide` is used as a value',
    fix: 'settleOrder',
  },
  'src/cross-direct-call.ts': {
    found: 'decision `settleOrder` is called directly as `settleOrder(command)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-dot-decide-call.ts': {
    found: 'decision `settleOrder` is called as `settleOrder.decide(command)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-effect-suspend.ts': {
    found: '`Workflow.decide` is called inside `Effect.suspend`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-from-result-decide.ts': {
    found: 'Effect.fromResult(settleOrder.decide(command))',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-helper-workflow-decide.ts': {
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
    found: 'decision `settleOrder` is stored in an array',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-in-object.ts': {
    found: 'decision `settleOrder` is stored in an object',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-nested-effect-gen.ts': {
    found: '`Workflow.decide` is called inside a nested `Effect.gen`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/cross-passed-argument.ts': {
    found: 'decision `settleOrder` is passed as an argument to `ship(...)`',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-rename-export.ts': {
    found: 'decision `settleOrder` is renamed to `stockDecision` on export',
    fix: 'own name `settleOrder`',
  },
  'src/cross-rename-import.ts': {
    found: 'decision `settleOrder` is renamed to `stockDecision` on import',
    fix: 'own name `settleOrder`',
  },
  'src/cross-returned.ts': {
    found: 'decision `settleOrder` is returned from a function',
    fix: 'Workflow.decide(settleOrder, command)',
  },
  'src/cross-unnamed-effect-fn.ts': {
    found: '`Workflow.decide` is called inside an unnamed `Effect.fn`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/decide-in-a-test.test.mts': {
    found: '`Workflow.decide` is used in test code',
    fix: 'it.prop(name, { of: [Command], subject: decision }',
  },
  // Holds no decision use: a re-export beside an export that names nothing of it.
  'src/decision-loop-right.ts': {
    rule: 'unrelated-exports',
    found: "(`* from './decision-loop-left.js'`), (`marker`)",
  },
  'src/default-parameter.ts': {
    found: 'decision `checkStock` is used as a default parameter',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/direct-call.ts': {
    found: 'decision `checkStock` is called directly as `checkStock(command)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/dot-decide-call.ts': {
    found: 'decision `checkStock` is called as `checkStock.decide(command)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/dot-decide-in-a-test.test.mts': {
    found: 'decision `checkStock` is called as `checkStock.decide(command)`',
    fix: 'it.prop(name, { of: [Command], subject: decision }',
  },
  'src/dynamic-import-hop.ts': {
    rule: 'opaque-hop',
    found: 'dynamic import with a non-literal specifier cannot be checked for decisions',
    fix: 'string literal specifier',
  },
  'src/effect-suspend.ts': {
    found: '`Workflow.decide` is called inside `Effect.suspend`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/from-result-decide.ts': {
    found: 'Effect.fromResult(checkStock.decide(command))',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/helper-workflow-decide.ts': {
    found: '`Workflow.decide` is called in helper `decideOrder`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/hop-unreadable.ts': {
    rule: 'opaque-hop',
    found: 'imported name `checkStock` from `./unreadable-barrel.js` is a decision',
    fix: 'import the decision directly',
  },
  'src/in-array.ts': {
    found: 'decision `checkStock` is stored in an array',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/in-object.ts': {
    found: 'decision `checkStock` is stored in an object',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/nested-effect-gen.ts': {
    found: '`Workflow.decide` is called inside a nested `Effect.gen`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/passed-argument.ts': {
    found: 'decision `checkStock` is passed as an argument to `ship(...)`',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/rename-export.ts': {
    found: 'decision `checkStock` is renamed to `stockDecision` on export',
    fix: 'own name `checkStock`',
  },
  'src/rename-import.ts': {
    found: 'decision `checkStock` is renamed to `stockDecision` on import',
    fix: 'own name `checkStock`',
  },
  'src/rest-namespace-decision.ts': {
    rule: 'opaque-hop',
    found: 'cannot tell whether rest binding `rest` holds a decision',
    fix: 'destructure the decision by its own name',
  },
  'src/returned.ts': {
    found: 'decision `checkStock` is returned from a function',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/unreadable-barrel.ts': {
    rule: 'opaque-hop',
    found: 're-export from `./nowhere.js` is a decision',
    fix: 'import the decision directly',
  },
  'src/unnamed-effect-fn.ts': {
    found: '`Workflow.decide` is called inside an unnamed `Effect.fn`',
    fix: "named `Effect.fn('<name>')`",
  },
  'src/wrong-argument.ts': {
    found: 'decision `checkStock` is passed to `Workflow.decide(...)` as argument 2 instead of the first',
    fix: 'Workflow.decide(checkStock, command)',
  },
  'src/make-assigned-later.ts': {
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-class-field.ts': {
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-factory.ts': {
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-inline.ts': {
    found: 'must be the direct initialiser of a top-level `const`',
    fix: 'export const decision = Workflow.make(...)',
  },
  'src/make-object.ts': {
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
    found: '`Workflow.decide` first argument `w` is not a known decision',
    fix: 'pass a decision declared as `const name = Workflow.make(...)`',
  },
  'src/workflow-type-annotation.ts': {
    found:
      '`MadeWorkflow` is a workflow type that cannot be named in an annotation outside `@systemfsoftware/effect-machine`',
    fix: 'use the decision value returned by `Workflow.make(...)`',
  },
  'tests/decision.helper.ts': {
    found: 'decision `checkStock` is called as `checkStock.decide(command)`',
    fix: 'it.prop(name, { of: [Command], subject: decision }',
  },
}
