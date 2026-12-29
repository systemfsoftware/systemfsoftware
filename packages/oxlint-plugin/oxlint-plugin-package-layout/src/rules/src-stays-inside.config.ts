export const meta = {
  type: 'problem',
  docs: {
    description: 'Nothing outside a src directory imports from inside it.',
  },
  schema: [],
  messages: {
    srcFromOutside:
      '`{{specifier}}` is forbidden. Expected: code under `src` is reached only from the same `src`, or through its package name. Actual: `{{specifier}}` reaches into a `src` directory that does not hold this file. Fix: import the package by its own name, move this file into that `src`, or move the imported file out of `src`.',
  },
} as const
