---
title: An entry module the host calls per request holds at most one ManagedRuntime, and nothing else mutable
applies_when:
  - writing a Cloudflare Worker's fetch handler, a WorkerEntrypoint or another entry whose bindings arrive with each call
  - building a ManagedRuntime, or calling Effect.runPromise in a request handler
  - memoizing a runtime by its environment or by request
tags: [worker, runtime, composition-root, module-scope]
---

Some hosts pass configuration and bindings only with each call, while the module lives as long as the process. A Cloudflare Worker's `fetch` handler and `WorkerEntrypoint` both work this way. That entry module is the composition root of its process.

When its layers hold a stateful resource or a background fiber, keep one `ManagedRuntime` in one module-level variable of the entry module, built on the first call and reused after that. A runtime built per call or per entrypoint instance is never finalized.

Hold exactly one. Never key runtimes by `env`, a request or any other object, because each new key keeps another runtime alive. Never put the variable in middleware, a helper, an adapter or a library, and store nothing beside it: configuration, clients and caches live in the runtime's layers.

A machine that serves one call runs inside that call's program with `Machine.runUntilFinal`, on this same runtime (pack: controlled-machines, runners-own-scope-services-and-restoration.md).

When the layers hold no stateful resource and no background fiber, keep no runtime. Run each call with `Effect.runPromise` and provide that call's configuration with `ConfigProvider.fromUnknown(env)`.

```typescript
// WRONG: every distinct env object keeps another runtime alive
const runtimes = new WeakMap<Env, ManagedRuntime.ManagedRuntime<App, never>>()
// RIGHT
let runtime: ManagedRuntime.ManagedRuntime<App, never> | undefined
export default {
  fetch: (request: Request, env: Env) => (runtime ??= ManagedRuntime.make(appLayer(env))).runPromise(handle(request)),
}
```
