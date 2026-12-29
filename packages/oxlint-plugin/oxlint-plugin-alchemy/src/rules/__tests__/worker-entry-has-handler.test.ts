import { workerEntryHasHandler } from '../worker-entry-has-handler.js'
import { createRuleTester } from './_tester.js'

const WORKERD_MODULE = 'cloudflare:workers'
const options = [{
  folders: ['apps/*/src'],
  allowedFiles: ['apps/worker-a/src/payload-worker.ts', 'apps/site/src/worker.ts'],
}]

createRuleTester().run('worker-entry-has-handler', workerEntryHasHandler, {
  valid: [
    {
      name: 'Should_Pass_When_AlchemyWorker',
      filename: '/repo/apps/worker-a/src/worker.ts',
      options,
      code:
        "import * as Cloudflare from '@alchemy.run/cloudflare'\nimport { Effect } from 'effect'\n\nexport default class OrdersWorker extends Cloudflare.Worker<OrdersWorker>()(\n  'OrdersWorker',\n  Effect.succeed({ main: import.meta.url }),\n  Effect.succeed({ build: () => Effect.succeed('built') }),\n) {}\n",
    },
    {
      name: 'Should_Pass_When_AmbientDefaultModule',
      filename: '/repo/apps/worker-a/src/esbuild-wasm-module.d.ts',
      options,
      code: "declare module 'virtual:esbuild-wasm' {\n  const module: WebAssembly.Module\n  export default module\n}\n",
    },
    {
      name: 'Should_Pass_When_AllowedWorkerFile',
      filename: '/repo/apps/worker-a/src/payload-worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class PayloadWorker extends WorkerEntrypoint {\n  process(): string {\n    return ''\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_SecondAllowedFile',
      filename: '/repo/apps/site/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class SiteWorker extends WorkerEntrypoint {\n  build(): string {\n    return ''\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_FileIsOutsideTheConfiguredFolders',
      filename: '/repo/packages/lib/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class Catalog extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_NamedSubclass',
      filename: '/repo/apps/demo/src/handler.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport class Reports extends WorkerEntrypoint {\n  load(): string {\n    return '1'\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_DefaultClassRegistersEventHandler',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class EventsWorker extends WorkerEntrypoint {\n  fetch(): Response {\n    return new Response('ok')\n  }\n\n  queue(): void {}\n\n  scheduled(): void {}\n\n  handleTask(): Promise<void> {\n    return Promise.resolve()\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_NamedEntryUnrelatedDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\nimport { Base } from './base.js'\n\nexport class Catalog extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default class Other extends Base {}\n`,
    },
    {
      name: 'Should_Pass_When_FetchHandlerUsesComputedStringLiteral',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class EventsWorker extends WorkerEntrypoint {\n  ['fetch'](): Response {\n    return new Response('ok')\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_FetchHandlerUsesStringLiteral',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class EventsWorker extends WorkerEntrypoint {\n  'fetch'(): Response {\n    return new Response('ok')\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_FetchHandlerUsesTemplateLiteral',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class EventsWorker extends WorkerEntrypoint {\n  [\`fetch\`](): Response {\n    return new Response('ok')\n  }\n}\n`,
    },
    {
      name: 'Should_Pass_When_ComputedIdentifierMethodIsUnknown',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nconst handler = 'fetch'\n\nexport default class EventsWorker extends WorkerEntrypoint {\n  [handler](): Response {\n    return new Response('ok')\n  }\n}\n`,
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
      name: 'Should_Report_When_FoldersOptionIsMissing',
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
        messageId: 'workerEntryWithoutHandler',
        data: { name: 'the default export', base: 'WorkerEntrypoint' },
      }],
    },
    {
      name: 'Should_Fail_When_ClassExpressionVariable',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nconst Demo = class extends WorkerEntrypoint {\n  hello(): string {\n    return 'hello'\n  }\n}\n\nexport default Demo\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_ClassThenDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint as Entry } from '${WORKERD_MODULE}'\n\nclass Demo extends Entry {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default Demo\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'Demo', base: 'Entry' } }],
    },
    {
      name: 'Should_Fail_When_DefaultClass',
      filename: '/repo/apps/worker-a/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class OrdersWorker extends WorkerEntrypoint {\n  build(): Promise<string> {\n    return Promise.resolve('built')\n  }\n}\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'OrdersWorker', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_FetchIsAClassField',
      filename: '/repo/apps/worker-a/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nexport default class OrdersWorker extends WorkerEntrypoint {\n  fetch = async () => new Response('ok')\n}\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'OrdersWorker', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_ExportAsDefault',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import { WorkerEntrypoint } from '${WORKERD_MODULE}'\n\nclass Demo extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport { Demo as default }\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_MultilineImportTrailingCode',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import {\n  DurableObject,\n  WorkerEntrypoint,\n} from '${WORKERD_MODULE}'\n\nclass Demo extends WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n\nexport default Demo\n\nexport class Room extends DurableObject {}\n`,
      errors: [{ messageId: 'workerEntryWithoutHandler', data: { name: 'Demo', base: 'WorkerEntrypoint' } }],
    },
    {
      name: 'Should_Fail_When_NamespaceImport',
      filename: '/repo/apps/demo/src/worker.ts',
      options,
      code:
        `import * as Workers from '${WORKERD_MODULE}'\n\nexport default class Demo extends Workers.WorkerEntrypoint {\n  ping(): string {\n    return 'pong'\n  }\n}\n`,
      errors: [{
        messageId: 'workerEntryWithoutHandler',
        data: { name: 'Demo', base: 'Workers.WorkerEntrypoint' },
      }],
    },
  ],
})
