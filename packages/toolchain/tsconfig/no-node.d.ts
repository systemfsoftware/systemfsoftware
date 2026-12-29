// Global `crypto` is not redeclared here: a base preset with `lib: ["dom"]` already
// declares `var crypto: Crypto` and its members, so a second declaration conflicts
// and interface merging cannot replace their types. The lint rule refuses
// crypto.subtle, crypto.randomUUID, and crypto.getRandomValues with the fix.
declare var process:
  'Node is not reachable from source. Hash: const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in the platform file.'
declare function require(
  moduleId:
    'Node is not reachable from source. Use the Effect replacement named in the lint message, or move the Node call to a platform file listed in the platformFiles option.',
): never

declare module 'node:crypto' {
  const useInstead:
    'Hash with const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'node:fs' {
  const useInstead:
    'File system access: const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'node:fs/promises' {
  const useInstead:
    'File system access: const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'node:path' {
  const useInstead:
    'Path operations: const path = yield* Path.Path from "effect/Path"; provide NodePath.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'node:child_process' {
  const useInstead:
    'Child processes: ChildProcessSpawner and ChildProcess from "effect/process"; provide NodeChildProcessSpawner.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'node:url' {
  const useInstead:
    'URLs: global URL and URLSearchParams, or const path = yield* Path.Path from "effect/Path" and yield* path.fromFileUrl(url) or yield* path.toFileUrl(path).'
  export = useInstead
}

declare module 'node:timers' {
  const useInstead:
    'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  export = useInstead
}

declare module 'node:timers/promises' {
  const useInstead:
    'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  export = useInstead
}

declare module 'node:os' {
  const useInstead:
    'Node is not reachable from source. Effect 4 has no node:os replacement; read environment values through Config.String from "effect/Config", or isolate it in a platform file and add that file to the lint rule platformFiles option.'
  export = useInstead
}

declare module 'node:module' {
  const useInstead:
    'Node is not reachable from source. Effect 4 has no node:module replacement; isolate it in a platform file and add that file to the lint rule platformFiles option.'
  export = useInstead
}

declare module 'node:buffer' {
  const useInstead: 'Binary data: Uint8Array and TextEncoder/TextDecoder; encode hex or base64 with effect/encoding.'
  export = useInstead
}

declare module 'node:console' {
  const useInstead: 'Console output: Console.Console from "effect/Console".'
  export = useInstead
}

declare module 'node:process' {
  const useInstead:
    'Node is not reachable from source. Process capabilities: Stdio.Stdio from "effect/Stdio", Config.String from "effect/Config", Clock.currentTimeMillis from "effect/Clock"; isolate the rest in a platform file.'
  export = useInstead
}

declare module 'node:stream' {
  const useInstead: 'Streams: Stream from "effect/Stream" or Web Streams.'
  export = useInstead
}

declare module 'node:stream/promises' {
  const useInstead: 'Streams: Stream from "effect/Stream" or Web Streams.'
  export = useInstead
}

declare module 'crypto' {
  const useInstead:
    'Hash with const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'fs' {
  const useInstead:
    'File system access: const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'fs/promises' {
  const useInstead:
    'File system access: const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'path' {
  const useInstead:
    'Path operations: const path = yield* Path.Path from "effect/Path"; provide NodePath.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'child_process' {
  const useInstead:
    'Child processes: ChildProcessSpawner and ChildProcess from "effect/process"; provide NodeChildProcessSpawner.layer from "@effect/platform-node" once, in the platform file.'
  export = useInstead
}

declare module 'url' {
  const useInstead:
    'URLs: global URL and URLSearchParams, or const path = yield* Path.Path from "effect/Path" and yield* path.fromFileUrl(url) or yield* path.toFileUrl(path).'
  export = useInstead
}

declare module 'timers' {
  const useInstead:
    'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  export = useInstead
}

declare module 'timers/promises' {
  const useInstead:
    'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  export = useInstead
}

declare module 'os' {
  const useInstead:
    'Node is not reachable from source. Effect 4 has no node:os replacement; read environment values through Config.String from "effect/Config", or isolate it in a platform file and add that file to the lint rule platformFiles option.'
  export = useInstead
}

declare module 'module' {
  const useInstead:
    'Node is not reachable from source. Effect 4 has no node:module replacement; isolate it in a platform file and add that file to the lint rule platformFiles option.'
  export = useInstead
}

declare module 'buffer' {
  const useInstead: 'Binary data: Uint8Array and TextEncoder/TextDecoder; encode hex or base64 with effect/encoding.'
  export = useInstead
}

declare module 'console' {
  const useInstead: 'Console output: Console.Console from "effect/Console".'
  export = useInstead
}

declare module 'process' {
  const useInstead:
    'Node is not reachable from source. Process capabilities: Stdio.Stdio from "effect/Stdio", Config.String from "effect/Config", Clock.currentTimeMillis from "effect/Clock"; isolate the rest in a platform file.'
  export = useInstead
}

declare module 'stream' {
  const useInstead: 'Streams: Stream from "effect/Stream" or Web Streams.'
  export = useInstead
}

declare module 'stream/promises' {
  const useInstead: 'Streams: Stream from "effect/Stream" or Web Streams.'
  export = useInstead
}
