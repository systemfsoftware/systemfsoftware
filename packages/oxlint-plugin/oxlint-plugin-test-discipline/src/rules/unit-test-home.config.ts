export const meta = {
  type: 'problem',
  docs: {
    description: 'A test file under `src/` sits in a `__tests__/` folder.',
  },
  schema: [],
  messages: {
    outsideTestsFolder:
      'A test file under `src/` belongs in a `__tests__/` folder. Expected: `__tests__/{{name}}`, one folder below the module it tests. A test of a function the module does not export goes in an `import.meta.vitest` block at the end of that module instead.',
  },
} as const
