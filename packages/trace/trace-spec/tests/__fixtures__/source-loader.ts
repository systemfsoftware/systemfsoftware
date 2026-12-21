import { dual } from 'effect/Function'

type ResolveContext = { readonly parentURL?: string }
type ResolvedModule = { readonly url: string }
type NextResolve = (specifier: string, context: ResolveContext) => Promise<ResolvedModule>
interface ResolveHook {
  (context: ResolveContext, nextResolve: NextResolve): (specifier: string) => Promise<ResolvedModule>
  (specifier: string, context: ResolveContext, nextResolve: NextResolve): Promise<ResolvedModule>
}

const resolveHook: ResolveHook = dual(
  3,
  (specifier: string, context: ResolveContext, nextResolve: NextResolve): Promise<ResolvedModule> => {
    if (specifier.endsWith('.js') && context.parentURL?.includes('/packages/') === true) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context)
    }
    return nextResolve(specifier, context)
  },
)

export { resolveHook as resolve }
