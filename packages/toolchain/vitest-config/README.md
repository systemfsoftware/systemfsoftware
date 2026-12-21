# @systemfsoftware/vitest-config

The Vitest configuration System F Software packages share: CI-aware timeouts and reporters, coverage settings, source-condition resolution, and a `defineConfig` that adds the `@systemfsoftware/vitest` guard to every block that runs tests.

## Install

Add it as a devDependency together with its peers and the guard's package. It is distributed as a workspace tarball of the [systemfsoftware flake](https://github.com/systemfsoftware/systemfsoftware) (`packages.<system>.vitest-config`), which `lib.mkConsumerStore` serves to an offline pnpm install.

| Package                   | Range                        |
| ------------------------- | ---------------------------- |
| `vitest` (peer)           | `^5`                         |
| `vite` (peer)             | `^8`                         |
| `@systemfsoftware/vitest` | the flake's `vitest` tarball |

`@systemfsoftware/vitest` must be a direct devDependency of the package whose tests run: `defineConfig` looks for it in that package's own `node_modules`.

## Usage

```ts
// vitest.config.ts
import { defineConfig } from '@systemfsoftware/vitest-config'

export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } })
```

`defineConfig` returns a promise, because finding the guard reads the file system. Vitest accepts a promised config.

On an agent run (`AGENT` set) or a CI run (`CI` set), `defineConfig` also sets `silent: 'passed-only'` on the root block, so only a failing test's console output is printed; a CI run adds the `agent` and `github-actions` reporters. An agent run also sets `sinceLastRun: true`, so it reruns only the tests whose loaded files changed since their last run; a CI or local run still runs every test. A `silent`, `reporters` or `sinceLastRun` the config sets itself is kept.

When the guard is missing, config load fails instead of running the tests unguarded, and the error names the `package.json` to fix.

## Agent scope

Outside CI, a run started by a coding agent (`AGENT` or `CLAUDECODE` set, `GITHUB_ACTIONS` not `true`) is refused before its tests start when:

- the package has no change against `origin/main` — committed since the merge-base, staged, edited or untracked;
- the block is marked `ci-only`;
- `git merge-base HEAD origin/main` cannot be computed.

CI runs are never refused. A refusal says what to do next (change the package, fetch `origin/main`, or push and let CI run it); it never assumes a package manager or task runner.

```ts
// vitest.config.ts
export default defineConfig({
  test: {
    tier: 'ci-only', // runs only in CI
  },
})
```

`tier` is `unit` (the default) or `ci-only`; `defineConfig` reads it and removes it before Vitest sees the config. Every block that runs tests gets the agent-scope global setup, prepended to the block's own `globalSetup` entries.

The package also ships an `agent-scope` command for a root gate:

```json
"gate:local": "agent-scope refuse-gate gate:local --instead 'pnpm turbo run test --filter <package>' && turbo ..."
```

`--instead` is the scoped command this repository wants an agent to run; the refusal quotes it. Without it the refusal names no command.

`agent-scope coverage` lists each package whose `test` script runs vitest but whose Vitest config does not import `defineConfig` from this package. It reads the package directories to check from stdin, one per line, so the repository lists its own packages, for example `pnpm -r exec pwd | agent-scope coverage`.

## Exports

| Export                    | What it is                                                                              |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `defineConfig`            | Vitest's `defineConfig` with the guard setup file and the fork's provided context added |
| `sharedConfig`            | the shared `test` settings, for a config that does not use `defineConfig`               |
| `sourceResolveConditions` | resolve conditions that read a workspace sibling's source instead of its build          |
| `isCI`                    | whether the run is classified as CI                                                     |

The package also exports `./agent-scope-global-setup` and `./agent-scope-global-setup-ci-only`: the global setup files `defineConfig` prepends to a `unit` and a `ci-only` block.

## License

[Apache-2.0](./LICENSE)
