import { env } from 'cloudflare:workers'
import data from './data.json'

export const read = () => {
  env.log.write('read')
  return data.items.map((item) => item)
}
