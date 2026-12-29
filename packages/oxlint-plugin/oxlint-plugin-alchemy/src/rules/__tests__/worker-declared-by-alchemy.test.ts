import { workerDeclaredByAlchemy } from '../worker-declared-by-alchemy.js'
import { createRuleTester } from './_tester.js'

const WORKERD_MODULE = 'cloudflare:workers'
const options = [{
  folders: ['apps/*/src'],
  allowedFiles: ['apps/worker-a/src/transpile-worker.ts', 'apps/site/src/worker.ts'],
}]

createRuleTester().run('worker-declared-by-alchemy', workerDeclaredByAlchemy, {
  valid: [
    {
      name: 'Should_Pass_When_AlchemyWorker',
      filename: '/repo/apps/worker-a/src/worker.ts',
      options,
      code:
        "import * as Cloudflare from '@alchemy.run/cloudflare'\nimport { Effect } from 'effect'\n\nexport default class AppBuilder extends Cloudflare.Worker<AppBuilder>()(\n  'AppBuilder',\n  Effect.succeed({ main: import.meta.url }),\n  Effect.succeed({ build: () => Effect.succeed('built') }),\n) {}\n",
    },
    {
      name: 'Should_Pass_When_AmbientDefaultModule',
      filename: '/repo/apps/worker-a/src/esbuild-wasm-module.d.ts',
      options,
      code: "declare module 'virtual:esbuild-wasm' {\n  const module: WebAssembly.Module\n  export default module\n}\n",
    },
    {
      name: 'Should_Pass_When_LoaderIsolate',
      filename: '/repo/apps/worker-a/src/transpile-worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class AppTranspiler extends WorkerEntrypoint {\n  transpile(): string {\n    return ''\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_SecondAllowedFile',
      filename: '/repo/apps/site/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class Site extends WorkerEntrypoint {\n  build(): string {\n    return ''\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_FileIsOutsideTheConfiguredFolders',
      filename: '/repo/packages/lib/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class Capability extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_NamedCapability',
      filename: '/repo/apps/demo/src/capability.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport class Markets extends WorkerEntrypoint {\n  quote(): string {\n    return '1'\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_DefaultClassRegistersEventHandler',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class Platform extends WorkerEntrypoint {\n  fetch(): Response {\n    return new Response('ok')\n  }\n\n  queue(): void {}\n\n  scheduled(): void {}\n\n  admitAdjutantSend(): Promise<void> {\n    return Promise.resolve()\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_NamedEntryUnrelatedDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\nimport { Base } from './base.js'\n\nexport class Capability extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default class Other extends Base {}\n`,
    },
    {
      name: 'Should_Pass_When_StringAndTypeImport',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import type { WorkerEntrypoint } from '${WORKERD_MODULE}'\nimport { Base } from './base.js'\n\nexport const sample = 'export default class Demo extends WorkerEntrypoint {}'\n\nexport type Entry = WorkerEntrypoint\n\nexport default class Demo extends Base {}\n`,
    },
  ],
  invalid: [
    {
      name: 'Should_Fail_When_ConfigurationIsMissing',
      filename: '/repo/apps/demo/src/worker.ts',
      code: `export default 1`,
      errors: [{ messageId: 'configurationError' }],
    },
    {
      name: 'Should_Fail_When_FoldersIsEmpty',
      filename: '/repo/apps/demo/src/worker.ts',
      options: [{ folders: [] }],
      code: `export default 1`,
      errors: [{ messageId: 'configurationError' }],
    },
    {
      name: 'Should_Fail_When_AnonymousDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n`,
      errors: [{
        messageId: 'handWrittenEntry',
        data: { name: 'the default export', base: 'WorkerEntrypoint' },
      }],
    },
    {
      name: 'Should_Fail_When_ClassExpressionVariable',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nconst Demo = class extends WorkerEntrypoint {\n  hello(): string {\n    return 'hello'\n  }\n}\n\nexport default Demo\n`,
      errors: [{ messageId: 'handWrittenEntry', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_ClassThenDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint as Entry } from '${WORKERD_MODULE}'\n\nclass Demo extends Entry {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default Demo\n`,
      errors: [{ messageId: 'handWrittenEntry', data: { name: 'Demo', base: 'Entry' } }],
    },
    {
      name: 'Should_Fail_When_DefaultClass',
      filename: '/repo/apps/worker-a/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class AppBuilder extends WorkerEntrypoint {\n  build(): Promise<string> {\n    return Promise.resolve('built')\n  }\n}\n`,
      errors: [{ messageId: 'handWrittenEntry', data: { name: 'AppBuilder', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_ExportAsDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nclass Demo extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport { Demo as default }\n`,
      errors: [{ messageId: 'handWrittenEntry', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_MultilineImportTrailingCode',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import {\n  DurableObject,\n  WorkerEntrypoint,\n} from '${WORKERD_MODULE}'\n\nclass Demo extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default Demo\n\nexport class Room extends DurableObject {}\n`,
      errors: [{ messageId: 'handWrittenEntry', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_NamespaceImport',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import * as Workers from '${WORKERD_MODULE}'\n\nexport default class Demo extends Workers.WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n`,
      errors: [{
        messageId: 'handWrittenEntry',
        data: { name: 'Demo', base: 'Workers.WorkerEntrypoint' },
      }],
    },
  ],
})
