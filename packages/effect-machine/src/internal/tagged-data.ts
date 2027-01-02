import type { StateSchema } from '../TaggedData.js'
import { tagsOf } from './schema-tags.js'

/** @internal */
export const oneTagOf = (schema: StateSchema): string => {
  const tags = tagsOf(schema)
  const [tag] = tags
  if (tag === undefined || tags.length > 1) {
    throw new TypeError(`this schema carries one literal tag, and it has ${tags.length}: [${tags.join(', ')}]`)
  }
  return tag
}

/** @internal */
export const refuseSharedName = (
  { owner, parts }: { readonly owner: string; readonly parts: ReadonlyArray<{ readonly name: string }> },
): void => {
  const names = parts.map(({ name }) => name)
  const shared = names.find((name, index) => names.indexOf(name) !== index)
  if (shared !== undefined) throw new TypeError(`${owner}: two parts share the name "${shared}"`)
}

/** @internal */
export const refuseSharedTag = (
  { kind, owner, schemas }: { readonly owner: string; readonly kind: string; readonly schemas: ReadonlyArray<object> },
): void => {
  const tags = schemas.flatMap((schema) => tagsOf(schema))
  const shared = tags.find((tag, index) => tags.indexOf(tag) !== index)
  if (shared !== undefined) throw new TypeError(`${owner}: two ${kind} share the _tag "${shared}"`)
}
