const clamp = (count: number) => Math.max(0, count)

export const reserve = (count: number) => clamp(count - 1)
export const release = (count: number) => clamp(count + 1)
