import { Schema as S } from 'effect'

const Options = S.Struct({})

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXPECTED = 'a Layer type whose provided and required services are named explicitly' as const
export const ACTUAL =
  'Layer.Any or Layer.Layer with an any type argument, which erases which services a layer provides and requires' as const
export const FIX =
  'name the output, error and input services on the Layer type, for example Layer.Layer<Output, Error, Input>' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Layer.Any and Layer.Layer<any> are forbidden, including through aliases and renamed imports; a layer names the services it provides and requires.',
  },
  schema: [Options],
  messages: { layerAny: MESSAGE },
} as const
