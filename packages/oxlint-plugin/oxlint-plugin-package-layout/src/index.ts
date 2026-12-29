import { noCrossPackageRelativePath } from './rules/no-cross-package-relative-path.js'
import { scriptsExportNothing } from './rules/scripts-export-nothing.js'
import { srcStaysInside } from './rules/src-stays-inside.js'

const PLUGIN_NAME = '@systemfsoftware/oxlint-plugin-package-layout'

const rule = (name: string): string => `${PLUGIN_NAME}/${name}`

const recommendedRules = {
  [rule('no-cross-package-relative-path')]: 'error',
  [rule('scripts-export-nothing')]: 'error',
  [rule('src-stays-inside')]: 'error',
} as const

export default {
  meta: {
    name: PLUGIN_NAME,
  },
  rules: {
    'no-cross-package-relative-path': noCrossPackageRelativePath,
    'scripts-export-nothing': scriptsExportNothing,
    'src-stays-inside': srcStaysInside,
  },
  configs: {
    recommended: {
      rules: recommendedRules,
    },
  },
}
