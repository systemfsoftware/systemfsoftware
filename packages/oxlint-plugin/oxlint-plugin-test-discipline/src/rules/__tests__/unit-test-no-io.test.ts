import { unitTestNoIo } from '../unit-test-no-io.js'
import { createRuleTester } from './_tester.js'

const filename = 'src/__tests__/settle.test.ts'
const refused = (name: string, module: string, code: string) => ({
  name,
  filename,
  code,
  errors: [{ messageId: 'ioModule' as const, data: { module } }],
})

const ruleTester = createRuleTester()

ruleTester.run('unit-test-no-io', unitTestNoIo, {
  valid: [
    { name: 'the module under test', filename, code: `import { settle } from '../settle.js'` },
    { name: 'an Effect service interface', filename, code: `import * as FileSystem from 'effect/FileSystem'` },
    { name: 'a Node module that computes', filename, code: `import { createHmac } from 'node:crypto'` },
    { name: 'a package whose name only starts like one', filename, code: `import { x } from 'pg-types-like'` },
    {
      name: 'a test outside src',
      filename: '/repo/pkg/tests/checkout.test.ts',
      code: `import { readFileSync } from 'node:fs'`,
    },
    {
      name: 'an integration test under src',
      filename: '/repo/x/src/__tests__/settle.integration.test.ts',
      code: `import { readFileSync } from 'node:fs'`,
    },
    {
      name: 'a source file under src',
      filename: '/repo/x/src/settle.ts',
      code: `import { readFileSync } from 'node:fs'`,
    },
    { name: 'a type', filename, code: `import type { Pool } from 'pg'` },
    { name: 'only types, each marked', filename, code: `import { type Pool, type Client } from 'pg'` },
    {
      name: 'a package named by extraIoModules is not refused when it is not listed',
      filename,
      code: `import { x } from '@example/io-other'`,
      options: [{ extraIoModules: ['@example/io'] }],
    },
  ],
  invalid: [
    refused('the file system', 'node:fs', `import { readFileSync } from 'node:fs'`),
    refused('the file system without its prefix', 'fs/promises', `import { readFile } from 'fs/promises'`),
    refused('a process', 'node:child_process', `import { spawn } from 'node:child_process'`),
    refused('a value beside a type', 'pg', `import { type Client, Pool } from 'pg'`),
    refused('a database driver', '@effect/sql-pg/PgClient', `import * as PgClient from '@effect/sql-pg/PgClient'`),
    refused('Alchemy', '@alchemy.run/cloudflare', `import * as Cloudflare from '@alchemy.run/cloudflare'`),
    refused('the Worker runtime', 'cloudflare:workers', `import { env } from 'cloudflare:workers'`),
    refused('an import for its effect', 'node:http', `import 'node:http'`),
    refused('an import inside the test', 'node:fs', `const fs = await import('node:fs')`),
    {
      name: 'an I/O package named by extraIoModules',
      filename,
      code: `import '@example/io/adapter'`,
      options: [{ extraIoModules: ['@example/io'] }],
      errors: [{ messageId: 'ioModule', data: { module: '@example/io/adapter' } }],
    },
  ],
})
