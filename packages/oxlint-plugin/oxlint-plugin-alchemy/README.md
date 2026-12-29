# @systemfsoftware/oxlint-plugin-alchemy

Oxlint rules for `*.run.ts` entry files and deployed Worker entry classes.

## Install

```bash
pnpm add -D @systemfsoftware/oxlint-plugin-alchemy
```

## Use

```ts
// oxlint.config.ts
import alchemy from '@systemfsoftware/oxlint-plugin-alchemy'
import { defineConfig } from 'oxlint'

export default defineConfig({
  jsPlugins: ['@systemfsoftware/oxlint-plugin-alchemy'],
  rules: {
    ...alchemy.configs.recommended.rules,
    '@systemfsoftware/oxlint-plugin-alchemy/worker-declared-by-alchemy': [
      'error',
      {
        folders: ['workers/*/src'],
        allowedFiles: ['workers/aux/src/payload-worker.ts'],
      },
    ],
  },
})
```

`configs.recommended` enables `run-file-default-stack`. `worker-declared-by-alchemy` requires the `folders` option, so it is enabled explicitly.

## Rules

| Rule                         | Refuses                                                                                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run-file-default-stack`     | A `*.run.ts` file that exports anything besides its default `Stack(...)`, or default-exports a call other than `Alchemy.Stack(...)` or `Stack(...)` imported from the module named by the `stackPackage` option. `stackPackage` is empty by default. |
| `worker-declared-by-alchemy` | In a `.ts` or `.tsx` file under the required `folders` option (excluding `.d.ts` files and the `allowedFiles` option), a default-exported class extending `WorkerEntrypoint` from `cloudflare:workers` that registers no event handler.              |

## Options

- `run-file-default-stack`: `stackPackage` (string, default `""`) names one module whose `Stack` named import is accepted alongside `Alchemy.Stack(...)`. An invalid `stackPackage` option reports a configuration error instead of falling back to the default.
- `worker-declared-by-alchemy`: `folders` (string array, required) lists folder patterns holding deployed Worker source, relative to the repository root; `*` matches one path segment. `allowedFiles` (string array, optional) lists file patterns exempt from the rule, with `*` matching one path segment. Without a matching `folders` pattern the rule reports a configuration error instead of staying silent.
