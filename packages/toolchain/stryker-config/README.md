# @systemfsoftware/stryker-config

The StrykerJS settings System F Software packages share, including structural mutation target discovery for `Workflow.make` and `Machine.define` constructor boundaries under `src/`.

## Install

Add it as a devDependency. It is distributed as a workspace tarball of the [systemfsoftware flake](https://github.com/systemfsoftware/systemfsoftware) (`packages.<system>.stryker-config`), which `lib.mkConsumerStore` serves to an offline pnpm install.

Its one peer, `@systemfsoftware/stryker-js` `^17.0.0 || ^18.0.0 || ^19.0.0` (stryker-js 17, 18 or 19), is optional: the package imports nothing from Stryker, it only produces the options you hand to it.

## Usage

```ts
// stryker.config.ts
import { sharedConfig } from '@systemfsoftware/stryker-config'

export default {
  ...sharedConfig,
  testRunner: { plugin: import.meta.resolve('@systemfsoftware/stryker-js-vitest-runner') },
}
```

A config spreads `sharedConfig` and sets no `mutate` of its own. A package with no structural constructor boundary carries no Stryker config and no `mutation` script; an enrolled package whose discovery finds no targets fails instead of running an empty set.

## Exports

| Export           | What it is                                                                                                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `workflowMutate` | the mutated set, frozen: files under `src/` that call `Workflow.make` or `Machine.define` through resolved imports, excluding test, fixture and mock paths              |
| `sharedConfig`   | pnpm package manager, per-test coverage analysis, incremental runs, `reports/mutation/` HTML and JSON reports, a break threshold of 100, and `mutate`: `workflowMutate` |

`STRYKER_CONCURRENCY` overrides the worker count.

## License

[Apache-2.0](./LICENSE)
