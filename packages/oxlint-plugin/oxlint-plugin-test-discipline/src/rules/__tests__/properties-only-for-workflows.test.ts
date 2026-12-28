import { propertiesOnlyForWorkflows } from '../properties-only-for-workflows.js'
import { createRuleTester } from './_tester.js'

const errors = [{ messageId: 'propertyOutsideItsModule' }]
const plainFile = '/repo/x/src/__tests__/settle.test.ts'

const ruleTester = createRuleTester()

ruleTester.run('properties-only-for-workflows', propertiesOnlyForWorkflows, {
  valid: [
    {
      name: 'a workflow property in its own file',
      filename: '/repo/x/src/__tests__/settle.workflow.property.test.ts',
      code: `it.prop('settles', { of: [S.Int] }, () => true)`,
    },
    {
      name: 'a plain example of a module that is not a workflow',
      filename: plainFile,
      code: `it('settles', function*({ expect }) { yield* expect(settle(1)).toBe(2) })`,
    },
    {
      name: 'a method named prop on something that is not the test',
      filename: plainFile,
      code: `builder.prop('color').required(); record.prop.toString()`,
    },
  ],
  invalid: [
    {
      name: 'an example file for a workflow',
      filename: '/repo/x/src/__tests__/settle.workflow.test.ts',
      code: `it('settles', function*({ expect }) { yield* expect(settle(1)).toBe(2) })`,
      errors: [{ messageId: 'workflowExampleFile' }],
    },
    {
      name: 'a property in a plain test file',
      filename: plainFile,
      code: `it.prop('settles', { of: [S.Int] }, () => true)`,
      errors,
    },
    {
      name: 'an Effect property in a plain test file',
      filename: plainFile,
      code: `it.effect.prop('settles', { of: [S.Int] }, () => Effect.succeed(true))`,
      errors,
    },
    {
      name: 'a skipped property in a plain test file',
      filename: plainFile,
      code: `it.prop.skip('settles', { of: [S.Int] }, () => true)`,
      errors,
    },
    {
      name: 'a property reached by a computed name',
      filename: plainFile,
      code: `it['prop']('settles', { of: [S.Int] }, () => true)`,
      errors,
    },
    {
      name: 'a property file of a module that is not a workflow',
      filename: '/repo/x/src/__tests__/settle.property.test.tsx',
      code: `it.prop('settles', { of: [S.Int] }, () => true)`,
      errors,
    },
    {
      name: 'a property in a helper beside the tests',
      filename: '/repo/x/src/__tests__/settles.ts',
      code: `it.prop('settles', { of: [S.Int] }, () => true)`,
      errors,
    },
  ],
})
