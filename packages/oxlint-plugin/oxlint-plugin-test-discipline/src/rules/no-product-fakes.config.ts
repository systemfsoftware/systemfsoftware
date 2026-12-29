export const meta = {
  type: 'problem',
  docs: {
    description:
      'Judges any file it runs on (enable it on source and test files under `src/`, `__tests__/` and an application folder and on `vitest.config.*` files): refuses `vi.mock`, `vi.doMock`, `vi.fn`, `vi.spyOn`, `vi.stubGlobal` and `sb.mock` calls, imports of `msw`, `jsdom` or `happy-dom`, and a `jsdom` or `happy-dom` environment in a Vitest config.',
  },
  schema: [],
  messages: {
    fakeApi:
      '`{{name}}` is a test double: a mock, spy or stub replaces real behavior, so the test proves the double, not the product. Move the decision into a function and test its answer, or drive the real handler in an integration scenario.',
    bannedImport:
      '`{{module}}` is a banned test dependency: a mock server or a DOM emulator lets a test run without the real product. Stories and journeys run in a real browser against the real stack; delete this import and use the real handler.',
    bannedEnvironment:
      "`environment: '{{environment}}'` runs vitest in an emulated DOM instead of a real browser. Use a real-browser environment so stories and journeys exercise the product.",
  },
} as const
