/**
 * Derive an oxlint rule's option type from the JSON Schema literal it ships in `meta.schema`.
 *
 * `Defaulted` names the properties `meta.defaultOptions` supplies; every other property is
 * absent from a user config and reads as `undefined`.
 */
export type OptionsFromSchema<
  Schema extends {
    readonly type: 'object'
    readonly properties: Readonly<Record<string, unknown>>
  },
  Defaulted extends keyof Schema['properties'] = never,
> =
  & {
    readonly [Key in Defaulted]: SchemaValue<Schema['properties'][Key]>
  }
  & {
    readonly [Key in Exclude<keyof Schema['properties'], Defaulted>]: SchemaValue<Schema['properties'][Key]> | undefined
  }

type SchemaValue<Schema> = Schema extends { readonly type: 'array'; readonly items: infer Items }
  ? Array<SchemaValue<Items>>
  : Schema extends { readonly type: 'string' } ? string
  : Schema extends { readonly type: 'boolean' } ? boolean
  : never

export const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const stringOption = (value: unknown, fallback: string): string => typeof value === 'string' ? value : fallback

export const stringArrayOption = (value: unknown, fallback: readonly string[]): string[] => {
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return [...value]
  return [...fallback]
}

export const booleanOption = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback

export const optionalStringOption = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined

export const optionalStringArrayOption = (value: unknown): string[] | undefined => {
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return [...value]
  return undefined
}
