export const meta = {
  type: 'problem',
  docs: {
    description:
      'A workflow is tested by the properties in its `<stem>.workflow.property.test.ts` and by nothing else, and no other test file holds a property.',
  },
  schema: [],
  messages: {
    propertyOutsideItsModule:
      'Only a workflow has its properties in a test file, `__tests__/<stem>.workflow.property.test.ts`. Expected here: move this property into an `import.meta.vitest` block at the end of the module it tests.',
    workflowExampleFile:
      'A workflow is tested by properties, never by examples. Expected here: a `<stem>.workflow.property.test.ts` whose `it.prop` names the workflow as its `subject` and draws its command.',
  },
} as const
