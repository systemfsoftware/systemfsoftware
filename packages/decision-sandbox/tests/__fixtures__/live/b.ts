export let bLive = 0

if (import.meta.vitest !== void 0) {
  bLive = 1
}

export const bValue = (): number => bLive
