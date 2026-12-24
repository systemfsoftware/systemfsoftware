---
"@systemfsoftware/omp-typescript-discipline": minor
---

Add the `driver-loads-in-its-layer` reminder. When an agent imports a third-party driver (`@effect/sql-pg`, `@libsql/client`, `@effect/ai-*`, `better-auth`, `viem`, `esbuild`, `tailwindcss`) at the top of the module that builds its client, the edit goes through and its result shows how to load the driver where the client is built.
