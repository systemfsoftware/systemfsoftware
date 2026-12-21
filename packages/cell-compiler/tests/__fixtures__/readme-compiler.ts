import { compileProject } from '@systemfsoftware/cell-compiler'
import { fileURLToPath } from 'node:url'

export const compileReadmeExample = compileProject({
  tsconfigPath: fileURLToPath(new URL('./two-roots/tsconfig.json', import.meta.url)),
})
