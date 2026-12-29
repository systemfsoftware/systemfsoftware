import { moduleCheck } from '@systemfsoftware/module-check/vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [moduleCheck()],
  build: { lib: { entry: 'src/total.ts', formats: ['es'] }, outDir: 'node_modules/.cache/vite' },
  test: { include: ['src/**/*.check.ts'] },
})
