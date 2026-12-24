---
description: A third-party driver loads where its client is built, so a module's importers, fakes and other adapters never load a driver they do not use
condition:
  - '(?:^|\n)[ \t]*import\s+(?!type\s)(?:\*\s*as\s+)?(\w+)\s+from\s*[''"](?:@effect/sql-pg|@libsql/client|@effect/ai-[\w-]+|better-auth(?!/client)|viem|esbuild(?:-wasm)?|tailwindcss|@tailwindcss/(?:node|oxide))(?:/[^''"]*)?[''"][\s\S]*?(?<![\w.$])\1(?:\.\w+)*\.(?:layer|layerConfig|layerFrom|make|makeClient|fromPool|model|createClient|createPublicClient|createWalletClient|betterAuth|build|context|initialize|transform|compile)\s*[(<]'
  - '(?:^|\n)[ \t]*import\s+(?!type\s)\{[^}]*?(?<!\btype\s+)\b(?!type\b)(\w+)\s*(?:,[^}]*)?\}\s*from\s*[''"](?:@effect/sql-pg|@libsql/client|@effect/ai-[\w-]+|better-auth(?!/client)|viem|esbuild(?:-wasm)?|tailwindcss|@tailwindcss/(?:node|oxide))(?:/[^''"]*)?[''"][\s\S]*?(?<![\w.$])\1(?:\.\w+)*\.(?:layer|layerConfig|layerFrom|make|makeClient|fromPool|model|build|context|initialize|transform|compile)\s*[(<]'
  - '(?:^|\n)[ \t]*import\s+(?!type\s)\{[^}]*?(?<!\btype\s+)\b((?:createClient|createPublicClient|createWalletClient|betterAuth|build|context|initialize|transform|compile)\b)\s*(?:,[^}]*)?\}\s*from\s*[''"](?:@libsql/client|better-auth(?!/client)|viem|esbuild(?:-wasm)?|tailwindcss|@tailwindcss/(?:node|oxide))(?:/[^''"]*)?[''"][\s\S]*?(?<![\w.$])(?:createClient|createPublicClient|createWalletClient|betterAuth|build|context|initialize|transform|compile)\s*[(<]'
  - '(?:^|\n)[ \t]*import\s+(?!type\s)\{[^}]*?(?<!\btype\s+)\b(?:createClient|createPublicClient|createWalletClient|betterAuth|build|context|initialize|transform|compile)\s+as\s+(\w+)\s*(?:,[^}]*)?\}\s*from\s*[''"](?:@libsql/client|better-auth(?!/client)|viem|esbuild(?:-wasm)?|tailwindcss|@tailwindcss/(?:node|oxide))(?:/[^''"]*)?[''"][\s\S]*?(?<![\w.$])\1\s*[(<]'
scope:
  - "tool:edit(**/*.ts)"
  - "tool:write(**/*.ts)"
  - "tool:edit(**/*.tsx)"
  - "tool:write(**/*.tsx)"
interruptMode: never
---

The edit is applied. It imports a driver at the top of the module that builds a client from it, so every file that imports this module loads the driver, even one that never builds the client. Load it where the client is built:

```ts
import type { PgClient } from '@effect/sql-pg/PgClient'

export const layer = Layer.unwrap(
  Effect.map(Effect.promise(() => import('@effect/sql-pg/PgClient')), (driver) => driver.layer({ url })),
)
```

In `Effect.gen`, write `const driver = yield* Effect.promise(() => import('…'))`; in an async function, `const driver = await import('…')`.

Legal: `import type`, and a value import in a module that builds nothing from the driver, such as a service tag, an error class or a pure helper. Re-issue only when the client is built from the loaded driver; that same-turn re-issue is not a new trigger.
