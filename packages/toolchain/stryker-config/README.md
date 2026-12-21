# @systemfsoftware/stryker-config

The StrykerJS settings System F Software packages share. Mutation targets come from the compiler manifest's emitted decision artifacts, so shells, processes, and unreachable source files are excluded.

## Install

Add it as a devDependency. It is distributed as a workspace tarball of the [systemfsoftware flake](https://github.com/systemfsoftware/systemfsoftware) (`packages.<system>.stryker-config`), which `lib.mkConsumerStore` serves to an offline pnpm install.

Its one peer, `@systemfsoftware/stryker-js` `^17.0.0 || ^18.0.0 || ^19.0.0` (stryker-js 17, 18 or 19), is optional: the package imports nothing from Stryker, it only produces the options you hand to it.

## Usage

```ts
// stryker.config.ts
import { sharedConfig } from '@systemfsoftware/stryker-config'
import manifest from './cell-compiler.manifest.json' with { type: 'json' }

export default {
  ...sharedConfig(manifest),
  testRunner: { plugin: import.meta.resolve('@systemfsoftware/stryker-js-vitest-runner') },
}
```

Compile the package first and pass its `cell-compiler/v2` manifest to `sharedConfig`. The config derives `mutate` from decision markers' emitted `.mjs`/`.js` paths; it does not mutate shells, processes, or CommonJS artifacts.

## Exports

| Export            | What it is                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mutationTargets` | the frozen, sorted, unique decision ESM artifact paths from a compiler manifest                                                                                                |
| `sharedConfig`    | pnpm package manager, per-test coverage analysis, incremental runs, `reports/mutation/` HTML and JSON reports, a break threshold of 100, and manifest-derived `mutate` targets |

`STRYKER_CONCURRENCY` overrides the worker count.

## License

[Apache-2.0](./LICENSE)
