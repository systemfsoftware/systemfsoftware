# @systemfsoftware/omp-typescript-discipline

## 1.2.0

### Minor Changes

- Add the `driver-loads-in-its-layer` reminder. When an agent edits a `.ts` or `.tsx` file so that it imports a third-party driver at the top of the module that builds its client, the edit goes through and its result shows how to load the driver where the client is built. The drivers are `@effect/sql-pg`, `@libsql/client`, `@effect/ai-*`, `better-auth` (not `better-auth/client`), `viem`, `esbuild`, `esbuild-wasm`, `tailwindcss`, `@tailwindcss/node` and `@tailwindcss/oxide`.
