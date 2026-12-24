import { fetch as go } from 'undici'

export const ask = (url: string) => go(url)
