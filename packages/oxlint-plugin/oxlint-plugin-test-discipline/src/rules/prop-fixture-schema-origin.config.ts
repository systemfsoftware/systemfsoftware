import { MESSAGE } from './path.config.js'

export const VIOLATION_NAME = 'a hand-rolled recursive schema fixture inside a test block' as const

export const EXPECTED =
  'a recursive fixture schema enters the block through a named local builder call, or its recursion point declares its generation with a visible toCodecArbitrary derivation or a recursionBudget ceiling' as const

export const ACTUAL =
  'the union and its recursion cycle are assembled inline, so the suite exercises a surrogate universe the shipped schema contract never declared and no budget gate grades' as const

export const FIX =
  "hoist the members into a named builder the annotated and counterfactual fixtures share, or declare the recursion point's generation in its annotation" as const

export const TEST_DECLARED_SCHEMA_NAME = 'a schema declared in a test file' as const
export const TEST_DECLARED_SCHEMA_EXPECTED =
  'a schema imported from the package source module that declares it, or a schema straight from a package such as S.Int' as const
export const TEST_DECLARED_SCHEMA_ACTUAL =
  'a property draw built in the call or whose binding is declared in the test file' as const
export const TEST_DECLARED_SCHEMA_FIX =
  'delete this schema and import the one the source module declares; when the source declares none, move this declaration into the source module that owns the value' as const

export const TEST_PATH_SCHEMA_NAME = 'a schema imported by a test from a test path' as const
export const TEST_PATH_SCHEMA_EXPECTED = 'a schema imported from the package source module that declares it' as const
export const TEST_PATH_SCHEMA_ACTUAL =
  'a property draw whose binding is imported from a test folder or test file' as const
export const TEST_PATH_SCHEMA_FIX =
  'import the schema the source module declares; delete the test-path schema and any fixture that held it' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'For every it.prop call in a test file, each element of the of draw must be imported from the package source or be a schema straight from a package such as S.Int; an element built in the call, declared in the test file, or imported from a test path (tests/, test/ outside src, __tests__/, __fixtures__/ or a test file) is refused. A property whose subject is a workflow is left to workflow-property-draws-command. Inside test scope, a recursive schema union must also enter through a named local builder or an imported helper, or its recursion point must declare its generation with a visible toCodecArbitrary derivation or recursionBudget ceiling. Outside test scope the rule is silent, because production schemas are the derivation-cost rule domain.',
  },
  schema: [],
  messages: {
    handRolledRecursiveFixture: MESSAGE,
    testDeclaredSchema: MESSAGE,
    testPathSchemaImport: MESSAGE,
  },
} as const
