# @systemfsoftware/oxlint-plugin-package-layout

Oxlint rules that keep relative paths, `src/` imports and `scripts/` exports inside the package that owns them.

## Install

```bash
pnpm add -D @systemfsoftware/oxlint-plugin-package-layout
```

## Use

```ts
// oxlint.config.ts
import packageLayout from '@systemfsoftware/oxlint-plugin-package-layout'
import { defineConfig } from 'oxlint'

export default defineConfig({
  jsPlugins: ['@systemfsoftware/oxlint-plugin-package-layout'],
  rules: { ...packageLayout.configs.recommended.rules },
})
```

All three rules run at `error` in the plugin's recommended set. `no-cross-package-relative-path` and `scripts-export-nothing` take no options; `src-stays-inside` accepts the optional `aliasPrefixes` option.

## Rules

| Rule                             | Refuses                                                                                                                                                                                                                          |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-cross-package-relative-path` | A relative filesystem path (`new URL(..., import.meta.url)`, `import.meta.dirname`, `__dirname`, `path.join` or `path.resolve`, a template or concatenation anchored on them) that resolves outside the package owning the file. |
| `src-stays-inside`               | A static import, re-export, dynamic `import()` or type `import()` from outside a `src/` directory that reaches into one, directly or through a configured `aliasPrefixes` alias.                                                 |
| `scripts-export-nothing`         | An export in a file under `scripts/`; scripts are run, never imported.                                                                                                                                                           |

`no-cross-package-relative-path` finds the package root from the nearest `package.json` above the file and skips files outside a package root. Each rule ignores files outside its subject.

## Options

- `src-stays-inside`: `aliasPrefixes` (string array, default `[]`) lists module specifier prefixes that resolve into the file's `src/` directory. A specifier starting with one of these prefixes is treated like a relative path into `src/`.
