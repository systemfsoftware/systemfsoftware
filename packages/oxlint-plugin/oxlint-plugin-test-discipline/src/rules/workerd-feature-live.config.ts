export const meta = {
  type: 'problem',
  docs: { description: 'A Gherkin feature in a workerd test lane declares its scenarios live.' },
  schema: [],
  messages: {
    notLive:
      "This feature runs in a workerd lane but is not declared live. Add `.live('<why it needs the real clock>')` before `.body(...)`. Without it effect-spec-runtime runs its scenarios under the simulation kernel's clock, the kernel fails under nodejs_compat (systemfsoftware/systemfsoftware#582), and the lane hangs after vitest's banner with no error.",
  },
} as const
