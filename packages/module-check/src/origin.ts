import type { Node } from 'oxc-parser'
import type { LibraryPackageName } from './resolve.js'

export type Origin =
  | {
    readonly kind: 'library'
    readonly packageName: LibraryPackageName
    readonly subpath: string
    readonly path: readonly string[]
  }
  /** `declaration` is the declarator, function or class in `file` that binds `name`. */
  | {
    readonly kind: 'declaration'
    readonly file: string
    readonly name: string
    readonly declaration: Node
    readonly path: readonly string[]
  }
  | { readonly kind: 'module-namespace'; readonly file: string }
  | { readonly kind: 'external'; readonly packageName: string }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'opaque'; readonly detail: string }
  | { readonly kind: 'unresolved'; readonly specifier: string; readonly detail: string }
  | { readonly kind: 'missing' }

export const describeOrigin = (origin: Origin): string => {
  switch (origin.kind) {
    case 'library':
      return `${origin.packageName}${origin.subpath === '' ? '' : `/${origin.subpath}`} ${[...origin.path].join('.')}`
    case 'declaration':
      return `declaration ${origin.name} in ${origin.file}`
    case 'module-namespace':
      return `module namespace ${origin.file}`
    case 'external':
      return `external package ${origin.packageName}`
    case 'unknown':
      return 'an unknown value'
    case 'opaque':
      return origin.detail
    case 'unresolved':
      return `unresolved import ${origin.specifier}`
    case 'missing':
      return 'a missing export'
  }
}
