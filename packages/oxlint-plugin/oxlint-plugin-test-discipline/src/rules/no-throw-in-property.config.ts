export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXPECTED = 'a property that answers false when the law does not hold'
export const FIX =
  'match both sides: Result.match(result, { onFailure: () => false, onSuccess: (value) => <law> }), or Option.match for an Option'

export const PROPERTY_FILE = /\.property\.test\.[cm]?[jt]sx?$/

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Code a property runs must not throw: no Result.getOrThrow, Option.getOrThrow, getOrThrowWith or throw statement in a property callback, or in any function of a *.property.test.* file. A throw reports a crash where the property should answer false, and hides which side of the result the law is about. A fixture built once when the file loads may still throw.',
  },
  schema: [],
  messages: {
    throwingUnwrap: MESSAGE,
    throwStatement: MESSAGE,
  },
} as const
