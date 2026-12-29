import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

import config, { jsPlugins } from '@systemfsoftware/oxlint-config-cell-architecture'

it('resolves every plugin it loads to a module file on this Node line', () => {
  const missing = jsPlugins.filter((specifier) =>
    !specifier.startsWith('file:') || !existsSync(fileURLToPath(specifier))
  )
  expect({ count: jsPlugins.length, missing }).toEqual({ count: config.jsPlugins?.length, missing: [] })
})

it('loads the effect-platform plugin and runs node-runtime-needs-engines at error', () => {
  expect(jsPlugins.some((specifier) => specifier.includes('oxlint-plugin-effect-platform'))).toBe(true)
  expect(config.rules?.['@systemfsoftware/oxlint-plugin-effect-platform/node-runtime-needs-engines']).toBe('error')
})
