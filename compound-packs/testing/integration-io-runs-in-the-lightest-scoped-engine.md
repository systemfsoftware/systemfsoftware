---
title: Integration tests run against real dependencies in the lightest scoped engine their contract supports, with the same resource hygiene on every tier
applies_when:
  - writing or reviewing an integration test that needs a database, broker, cache, HTTP peer, filesystem, child process, built artifact or other external resource
  - choosing the engine or runtime that backs an integration test's I/O
  - a test needs Postgres SQL features, several concurrent connections, a service with no embedded engine, or an OS-level dependency
  - a test needs a packaged image, a real OS tool such as git, or a bundled CLI run as a real process
  - a test, fixture or helper reads or writes the host filesystem, binds a host port, starts a child process or uses a container runtime
  - reviewing an integration test for fake-integration smells
tags: [integration, embedded-engine, sqlite, pglite, miniflare, microvm, testcontainers, containers, scope, io, child-process]
---

An integration test exercises a boundary adapter, subsystem, or shipped artifact against a real dependency or runtime in the lightest scoped isolation that supports its contract, and asserts observable outcomes produced through that real boundary.

Two parts apply to every integration test. Hygiene applies to every tier. The engine ladder picks the tier, and no test must use a particular one.

**Hygiene (every tier).**

- Acquire every resource (embedded database, local runtime, spawned process, container or microVM) in the test's Effect Scope with `Effect.acquireRelease`, inside `Layer.effect` when a layer provides it, and tear it down when the scope exits, including after a failure.
- Bind ephemeral loopback ports only, and read them back from the engine. Never bind a fixed host port.
- Wait for readiness by bounded polling or a container wait strategy. Never use a fixed sleep.
- Never mutate a shared host path. Each test creates its own files, repositories and data under run-unique names in a scoped location, and removes them on scope exit, so parallel workers never share mutable state.
- Never spawn an unscoped host process. A process started inside a scoped container is scoped by that container and may be run there.

**Engine ladder (the lightest tier that supports the contract).** Pick the lowest tier whose real protocol or runtime supports every capability the test exercises, and declare that tier in the test's Layer. Never downgrade at runtime, such as falling back to a lighter engine because `/dev/kvm` or a container runtime is missing.

1. **Tier 1, in-process engines.** SQLite `:memory:` for a SQLite adapter. For Postgres: an in-memory PGlite served over the Postgres wire protocol by `@electric-sql/pglite-socket` on an ephemeral loopback port, driven by the real Postgres client at pool size 1. For the filesystem: `@systemfsoftware/effect-memfs`. A hand-built port fake is never an integration test's backing resource; fakes belong to unit tests and to the shared contract suites (`port-fakes-share-a-contract-suite.md`).
2. **Tier 2, the platform's local runtime or a scoped process.** A Worker's bundle runs in Miniflare/workerd, acquired in the test's Scope. The application's own process or a CLI runs as a scoped process: spawned in a scope, its port read back, and its stdout, stderr and exit code observed through the scope.
3. **Tier 3, a scoped container or KVM microVM.** Use a container (Testcontainers, Docker or Podman) or a microVM when the test needs a packaged image, a real OS tool such as git, a service or database extension without an embedded engine, or OS-level semantics. Acquire a container in a layer with a wait strategy and release it on scope exit. Acquire a microVM with `MicroVM.spec(image).withExposedPorts([p]).scoped`, resolve its mapped loopback port with `MicroVM.port(vm, p)`, and verify readiness with a bounded client poll over that port.

A shipped-artifact test asserts what the artifact's consumer observes: its return value, stdout, stderr, exit code, and the outputs it documents (such as a coverage report), plus state read back through the artifact's own operations.

Delete any test labelled as an integration test that does no real I/O (`Layer.empty` over pure fixtures), or that breaks the SQL, adapter or Feature rules in this pack. Replace covered system behaviour per `failing-tests-are-fixed-not-weakened.md`.

```typescript
// WRONG: unscoped container, fixed host port, and a fixed sleep for readiness
const container = await new GenericContainer('postgres:17-alpine')
  .withExposedPorts({ container: 5432, host: 5432 })
  .start()
await new Promise((resolve) => setTimeout(resolve, 5000))

// RIGHT: a container acquired in a layer's scope, an ephemeral mapped port read back from the engine,
// a wait strategy for readiness, and teardown when the scope exits
const DatabaseLive = Layer.effect(Database)(
  Effect.gen(function*() {
    const container = yield* Effect.acquireRelease(
      Effect.promise(() =>
        new GenericContainer('postgres:17-alpine')
          .withEnvironment({ POSTGRES_PASSWORD: 'test' })
          .withExposedPorts(5432)
          .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
          .start()
      ),
      (started) => Effect.promise(() => started.stop()),
    )
    return Database.of({
      url: `postgres://postgres:test@${container.getHost()}:${container.getMappedPort(5432)}/postgres`,
    })
  }),
)
```
