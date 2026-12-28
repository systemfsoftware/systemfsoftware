import { ignorePatterns } from '@systemfsoftware/oxlint-config-rule-authoring'
import dmmfWorkflow from '@systemfsoftware/oxlint-plugin-dmmf-workflow'
import effectSchema from '@systemfsoftware/oxlint-plugin-effect-schema'
import type { OxlintConfig } from 'oxlint'

export const jsPlugins: readonly string[] = [
  import.meta.resolve('@systemfsoftware/oxlint-plugin-effect-schema'),
  import.meta.resolve('@systemfsoftware/oxlint-plugin-dmmf-workflow'),
  import.meta.resolve('@systemfsoftware/oxlint-plugin-effect-platform'),
]

export const plugins: NonNullable<OxlintConfig['plugins']> = [
  'typescript',
  'import',
  'unicorn',
  'jsdoc',
  'node',
  'oxc',
  'promise',
]

export const options: NonNullable<OxlintConfig['options']> = {
  typeAware: true,
}

const typeSafetyRules: NonNullable<OxlintConfig['rules']> = {
  'typescript/no-explicit-any': 'error',
  'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
  'typescript/no-non-null-assertion': 'error',
}

const stockRules: NonNullable<OxlintConfig['rules']> = {
  'vitest/no-standalone-expect': 'off',
  ...typeSafetyRules,
  'typescript/no-unsafe-argument': 'error',
  'typescript/no-unsafe-assignment': 'error',
  'typescript/no-unsafe-call': 'error',
  'typescript/no-unsafe-member-access': 'error',
  'typescript/no-unsafe-return': 'error',
  'typescript/ban-ts-comment': [
    'error',
    {
      'ts-expect-error': 'allow-with-description',
      'ts-ignore': true,
      'ts-nocheck': true,
      'ts-check': false,
      minimumDescriptionLength: 10,
    },
  ],
  'unicorn/no-abusive-eslint-disable': 'error',
  'typescript/no-floating-promises': 'error',
  'typescript/no-misused-promises': 'error',
  'typescript/await-thenable': 'error',
  'typescript/only-throw-error': 'error',
  'no-throw-literal': 'error',
  'typescript/no-unnecessary-condition': 'error',
  'typescript/strict-boolean-expressions': 'error',
  'typescript/no-unnecessary-type-assertion': 'error',
  'typescript/switch-exhaustiveness-check': [
    'error',
    { allowDefaultCaseForExhaustiveSwitch: false, considerDefaultExhaustiveForUnions: false },
  ],
  'typescript/no-base-to-string': 'error',
  'import/no-cycle': 'error',
  'import/no-mutable-exports': 'error',
  'no-var': 'error',
}

export const rules: NonNullable<OxlintConfig['rules']> = {
  ...stockRules,
  ...effectSchema.configs.recommended.rules,
  ...dmmfWorkflow.configs.recommended.rules,
}

/** Rules about where a decision lives reach `src/` and tests only; an example or a type fixture may hold one inline. */
const decisionFileRules: NonNullable<OxlintConfig['rules']> = {
  '@systemfsoftware/oxlint-plugin-dmmf-workflow/make-file-location': 'off',
  '@systemfsoftware/oxlint-plugin-dmmf-workflow/workflow-file-export-topology': 'off',
  '@systemfsoftware/oxlint-plugin-dmmf-workflow/damp-workflow-stem': 'off',
  '@systemfsoftware/oxlint-plugin-dmmf-workflow/workflow-file-make-presence': 'off',
  '@systemfsoftware/oxlint-plugin-dmmf-workflow/decision-code-imports': 'off',
}

/** Every file of the package, `lib/` and `bin/` included, not only the `src/` and test files the overrides reach. */
export const packageRules: NonNullable<OxlintConfig['rules']> = {
  ...typeSafetyRules,
  '@systemfsoftware/oxlint-plugin-effect-platform/node-runtime-needs-engines': 'error',
  ...dmmfWorkflow.configs.recommended.rules,
  ...decisionFileRules,
}

const testFilePatterns = [
  '**/*.test.ts',
  '**/*.spec.ts',
  '**/__tests__/**',
  '**/tests/**',
] as const

const complexityOverrides: NonNullable<OxlintConfig['overrides']> = [
  {
    files: ['**/src/**'],
    rules: { complexity: ['error', { max: 2, variant: 'modified' }] },
  },
  ...dmmfWorkflow.configs.recommended.overrides,
  {
    files: [...testFilePatterns],
    rules: { complexity: 'off' },
  },
]

const sourceAndTestOverrides: NonNullable<OxlintConfig['overrides']> = [
  {
    files: ['**/src/**', '**/*.test.ts'],
    rules: {
      ...rules,
    },
  },
]

export const overrides: NonNullable<OxlintConfig['overrides']> = [
  ...sourceAndTestOverrides,
  ...complexityOverrides,
]

const dmmf: OxlintConfig = {
  plugins: [...plugins],
  jsPlugins: [...jsPlugins],
  options: { ...options },
  categories: { correctness: 'error' },
  rules: { ...packageRules },
  overrides: [...overrides],
  ignorePatterns: [...ignorePatterns],
}

export default dmmf
