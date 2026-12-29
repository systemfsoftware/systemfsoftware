// Global `crypto` is not redeclared here: a base preset with `lib: ["dom"]` already
// declares `var crypto: Crypto` and its members, so a second declaration conflicts
// and interface merging cannot replace their types. The lint rule refuses
// crypto.subtle, crypto.randomUUID, and crypto.getRandomValues with the fix.
declare var process:
  'Node is not reachable from source. Hash: const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in the platform file.'
declare function require(
  moduleId:
    'Node is not reachable from source. Use the Effect replacement named in the lint message (for example Digest.Digest from "effect/crypto/Digest" for hashing, or FileSystem.FileSystem from "effect/FileSystem" for files), or move the Node call to a platform file listed in the platformFiles option.',
): never

declare module 'node:crypto' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. For hashing use Digest.Digest from "effect/crypto/Digest", for HMAC use Mac.Mac from "effect/crypto/Mac", and for randomness use SecureRandom.SecureRandom from "effect/crypto/SecureRandom"; provide the matching NodeCrypto.layer* from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  const hashFix: {
    readonly fix:
      'Hash: use const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in a platform file.'
  }
  export const createHash: typeof hashFix
  const hmacFix: {
    readonly fix:
      'HMAC: use const mac = yield* Mac.Mac from "effect/crypto/Mac", then generateKey(Mac.hmacSha256) and sign(key, bytes) or verify(key, tag, bytes); provide NodeCrypto.layerMac from "@effect/platform-node" once, in a platform file.'
  }
  export const createHmac: typeof hmacFix
  const randomBytesFix: {
    readonly fix:
      'Random bytes: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.randomBytes(size); encode with Hex or Base64 from "effect/encoding"; provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const randomBytes: typeof randomBytesFix
  const randomUuidFix: {
    readonly fix:
      'UUID: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.uuidV4(); provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const randomUUID: typeof randomUuidFix
  const getRandomValuesFix: {
    readonly fix:
      'Random values: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.randomBytes(view.byteLength) and copy into view; provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const getRandomValues: typeof getRandomValuesFix
  const keyDerivationFix: {
    readonly fix:
      'Key derivation: use Crypto from "effect/crypto" or isolate node:crypto key derivation in a platform file listed in the platformFiles option.'
  }
  export const pbkdf2: typeof keyDerivationFix
  export const pbkdf2Sync: typeof keyDerivationFix
  export const scrypt: typeof keyDerivationFix
  export const scryptSync: typeof keyDerivationFix
  const keyPairFix: {
    readonly fix:
      'Key pairs: use Crypto from "effect/crypto" or isolate node:crypto key generation in a platform file listed in the platformFiles option.'
  }
  export const generateKeyPair: typeof keyPairFix
  export const generateKeyPairSync: typeof keyPairFix
  const signFix: {
    readonly fix:
      'Signing: use Digest.Digest from "effect/crypto/Digest" or Mac.Mac from "effect/crypto/Mac", or isolate node:crypto signing in a platform file listed in the platformFiles option.'
  }
  export const sign: typeof signFix
  export const verify: typeof signFix
  const webcryptoFix: {
    readonly fix:
      'WebCrypto: use Digest.Digest from "effect/crypto/Digest", Mac.Mac from "effect/crypto/Mac", and SecureRandom.SecureRandom from "effect/crypto/SecureRandom"; provide the matching NodeCrypto.layer* from "@effect/platform-node" once, in a platform file.'
  }
  export const webcrypto: typeof webcryptoFix
}

declare module 'node:fs' {
  const useInstead: {
    readonly fix:
      'File system: use const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const readFile: typeof useInstead
  export const readFileSync: typeof useInstead
  export const writeFile: typeof useInstead
  export const writeFileSync: typeof useInstead
  export const appendFile: typeof useInstead
  export const appendFileSync: typeof useInstead
  export const existsSync: typeof useInstead
  export const mkdir: typeof useInstead
  export const mkdirSync: typeof useInstead
  export const readdir: typeof useInstead
  export const readdirSync: typeof useInstead
  export const stat: typeof useInstead
  export const statSync: typeof useInstead
  export const rm: typeof useInstead
  export const rmSync: typeof useInstead
  export const unlink: typeof useInstead
  export const unlinkSync: typeof useInstead
  export const createReadStream: typeof useInstead
  export const createWriteStream: typeof useInstead
  export const promises: typeof useInstead
}

declare module 'node:fs/promises' {
  const useInstead: {
    readonly fix:
      'File system: use const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const readFile: typeof useInstead
  export const writeFile: typeof useInstead
  export const appendFile: typeof useInstead
  export const readdir: typeof useInstead
  export const stat: typeof useInstead
  export const lstat: typeof useInstead
  export const mkdir: typeof useInstead
  export const rm: typeof useInstead
  export const unlink: typeof useInstead
  export const copyFile: typeof useInstead
  export const rename: typeof useInstead
  export const realpath: typeof useInstead
  export const open: typeof useInstead
}

declare module 'node:path' {
  const useInstead: {
    readonly fix:
      'Path operations: use const path = yield* Path.Path from "effect/Path"; provide NodePath.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const join: typeof useInstead
  export const resolve: typeof useInstead
  export const dirname: typeof useInstead
  export const basename: typeof useInstead
  export const extname: typeof useInstead
  export const normalize: typeof useInstead
  export const relative: typeof useInstead
  export const parse: typeof useInstead
  export const format: typeof useInstead
  export const isAbsolute: typeof useInstead
  export const sep: typeof useInstead
  export const delimiter: typeof useInstead
  export const posix: typeof useInstead
  export const win32: typeof useInstead
}

declare module 'node:child_process' {
  const useInstead: {
    readonly fix:
      'Child processes: use ChildProcessSpawner and ChildProcess from "effect/process"; provide NodeChildProcessSpawner.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const spawn: typeof useInstead
  export const spawnSync: typeof useInstead
  export const exec: typeof useInstead
  export const execSync: typeof useInstead
  export const execFile: typeof useInstead
  export const execFileSync: typeof useInstead
  export const fork: typeof useInstead
}

declare module 'node:url' {
  const useInstead: {
    readonly fix:
      'URLs: use global URL and URLSearchParams, or const path = yield* Path.Path from "effect/Path" with path.fromFileUrl(url) / path.toFileUrl(path); provide NodePath.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const fileURLToPath: typeof useInstead
  export const pathToFileURL: typeof useInstead
  export const format: typeof useInstead
  export const parse: typeof useInstead
  export const resolve: typeof useInstead
  export const URL: typeof useInstead
  export const URLSearchParams: typeof useInstead
}

declare module 'node:timers' {
  const useInstead: {
    readonly fix:
      'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  }
  export default useInstead
  export const setTimeout: typeof useInstead
  export const clearTimeout: typeof useInstead
  export const setInterval: typeof useInstead
  export const clearInterval: typeof useInstead
  export const setImmediate: typeof useInstead
  export const clearImmediate: typeof useInstead
}

declare module 'node:timers/promises' {
  const useInstead: {
    readonly fix:
      'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  }
  export default useInstead
  export const setTimeout: typeof useInstead
  export const setInterval: typeof useInstead
  export const setImmediate: typeof useInstead
}

declare module 'node:os' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Effect 4 has no node:os replacement; read environment values through Config.String from "effect/Config", or isolate node:os in a platform file and add that file to the lint rule platformFiles option.'
  }
  export default useInstead
  export const platform: typeof useInstead
  export const arch: typeof useInstead
  export const homedir: typeof useInstead
  export const tmpdir: typeof useInstead
  export const hostname: typeof useInstead
  export const cpus: typeof useInstead
  export const totalmem: typeof useInstead
  export const freemem: typeof useInstead
  export const networkInterfaces: typeof useInstead
  export const userInfo: typeof useInstead
  export const EOL: typeof useInstead
  export const endianness: typeof useInstead
  export const release: typeof useInstead
  export const type: typeof useInstead
  export const uptime: typeof useInstead
  export const loadavg: typeof useInstead
  export const constants: typeof useInstead
}

declare module 'node:module' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Effect 4 has no node:module replacement; use ES module imports and import.meta, or isolate node:module in a platform file and add that file to the lint rule platformFiles option.'
  }
  export default useInstead
  export const createRequire: typeof useInstead
  export const builtinModules: typeof useInstead
  export const isBuiltin: typeof useInstead
  export const register: typeof useInstead
  export const syncBuiltinESMExports: typeof useInstead
  export const findSourceMap: typeof useInstead
  export const SourceMap: typeof useInstead
  export const Module: typeof useInstead
}

declare module 'node:buffer' {
  const useInstead: {
    readonly fix:
      'Binary data: use Uint8Array and TextEncoder/TextDecoder, and encode hex or base64 with Hex or Base64 from "effect/encoding".'
  }
  export default useInstead
  export const Buffer: typeof useInstead
  export const SlowBuffer: typeof useInstead
  export const kMaxLength: typeof useInstead
  export const constants: typeof useInstead
  export const atob: typeof useInstead
  export const btoa: typeof useInstead
  export const isUtf8: typeof useInstead
  export const transcode: typeof useInstead
  export const Blob: typeof useInstead
  export const File: typeof useInstead
  export const resolveObjectURL: typeof useInstead
}

declare module 'node:console' {
  const useInstead: {
    readonly fix: 'Console output: use const console = yield* Console.Console from "effect/Console".'
  }
  export default useInstead
  export const Console: typeof useInstead
  export const log: typeof useInstead
  export const error: typeof useInstead
  export const warn: typeof useInstead
  export const info: typeof useInstead
  export const debug: typeof useInstead
  export const trace: typeof useInstead
  export const assert: typeof useInstead
  export const dir: typeof useInstead
  export const table: typeof useInstead
  export const time: typeof useInstead
  export const timeEnd: typeof useInstead
  export const count: typeof useInstead
  export const countReset: typeof useInstead
  export const group: typeof useInstead
  export const groupEnd: typeof useInstead
}

declare module 'node:process' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Process capabilities: use Stdio.Stdio from "effect/Stdio" for arguments and standard I/O, Config.String from "effect/Config" for environment, and Clock.currentTimeMillis from "effect/Clock" for time; isolate the rest in a platform file.'
  }
  export default useInstead
  export const argv: typeof useInstead
  export const env: typeof useInstead
  export const exit: typeof useInstead
  export const cwd: typeof useInstead
  export const chdir: typeof useInstead
  export const nextTick: typeof useInstead
  export const platform: typeof useInstead
  export const arch: typeof useInstead
  export const version: typeof useInstead
  export const versions: typeof useInstead
  export const pid: typeof useInstead
  export const ppid: typeof useInstead
  export const stdin: typeof useInstead
  export const stdout: typeof useInstead
  export const stderr: typeof useInstead
  export const hrtime: typeof useInstead
  export const memoryUsage: typeof useInstead
  export const uptime: typeof useInstead
  export const umask: typeof useInstead
  export const kill: typeof useInstead
  export const abort: typeof useInstead
  export const title: typeof useInstead
  export const execArgv: typeof useInstead
  export const execPath: typeof useInstead
  export const release: typeof useInstead
  export const features: typeof useInstead
}

declare module 'node:stream' {
  const useInstead: {
    readonly fix: 'Streams: use import * as Stream from "effect/Stream" or the Web ReadableStream/WritableStream APIs.'
  }
  export default useInstead
  export const Stream: typeof useInstead
  export const Readable: typeof useInstead
  export const Writable: typeof useInstead
  export const Duplex: typeof useInstead
  export const Transform: typeof useInstead
  export const PassThrough: typeof useInstead
  export const pipeline: typeof useInstead
  export const finished: typeof useInstead
  export const addAbortSignal: typeof useInstead
  export const isReadable: typeof useInstead
  export const isWritable: typeof useInstead
  export const compose: typeof useInstead
}

declare module 'node:stream/promises' {
  const useInstead: {
    readonly fix: 'Streams: use import * as Stream from "effect/Stream" or the Web ReadableStream/WritableStream APIs.'
  }
  export default useInstead
  export const pipeline: typeof useInstead
  export const finished: typeof useInstead
}

declare module 'crypto' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. For hashing use Digest.Digest from "effect/crypto/Digest", for HMAC use Mac.Mac from "effect/crypto/Mac", and for randomness use SecureRandom.SecureRandom from "effect/crypto/SecureRandom"; provide the matching NodeCrypto.layer* from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  const hashFix: {
    readonly fix:
      'Hash: use const digest = yield* Digest.Digest from "effect/crypto/Digest", then yield* digest.digestHex(Digest.sha256, bytes); provide NodeCrypto.layerDigest from "@effect/platform-node" once, in a platform file.'
  }
  export const createHash: typeof hashFix
  const hmacFix: {
    readonly fix:
      'HMAC: use const mac = yield* Mac.Mac from "effect/crypto/Mac", then generateKey(Mac.hmacSha256) and sign(key, bytes) or verify(key, tag, bytes); provide NodeCrypto.layerMac from "@effect/platform-node" once, in a platform file.'
  }
  export const createHmac: typeof hmacFix
  const randomBytesFix: {
    readonly fix:
      'Random bytes: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.randomBytes(size); encode with Hex or Base64 from "effect/encoding"; provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const randomBytes: typeof randomBytesFix
  const randomUuidFix: {
    readonly fix:
      'UUID: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.uuidV4(); provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const randomUUID: typeof randomUuidFix
  const getRandomValuesFix: {
    readonly fix:
      'Random values: use const random = yield* SecureRandom.SecureRandom from "effect/crypto/SecureRandom", then random.randomBytes(view.byteLength) and copy into view; provide NodeCrypto.layerSecureRandom from "@effect/platform-node" once, in a platform file.'
  }
  export const getRandomValues: typeof getRandomValuesFix
  const keyDerivationFix: {
    readonly fix:
      'Key derivation: use Crypto from "effect/crypto" or isolate node:crypto key derivation in a platform file listed in the platformFiles option.'
  }
  export const pbkdf2: typeof keyDerivationFix
  export const pbkdf2Sync: typeof keyDerivationFix
  export const scrypt: typeof keyDerivationFix
  export const scryptSync: typeof keyDerivationFix
  const keyPairFix: {
    readonly fix:
      'Key pairs: use Crypto from "effect/crypto" or isolate node:crypto key generation in a platform file listed in the platformFiles option.'
  }
  export const generateKeyPair: typeof keyPairFix
  export const generateKeyPairSync: typeof keyPairFix
  const signFix: {
    readonly fix:
      'Signing: use Digest.Digest from "effect/crypto/Digest" or Mac.Mac from "effect/crypto/Mac", or isolate node:crypto signing in a platform file listed in the platformFiles option.'
  }
  export const sign: typeof signFix
  export const verify: typeof signFix
  const webcryptoFix: {
    readonly fix:
      'WebCrypto: use Digest.Digest from "effect/crypto/Digest", Mac.Mac from "effect/crypto/Mac", and SecureRandom.SecureRandom from "effect/crypto/SecureRandom"; provide the matching NodeCrypto.layer* from "@effect/platform-node" once, in a platform file.'
  }
  export const webcrypto: typeof webcryptoFix
}

declare module 'fs' {
  const useInstead: {
    readonly fix:
      'File system: use const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const readFile: typeof useInstead
  export const readFileSync: typeof useInstead
  export const writeFile: typeof useInstead
  export const writeFileSync: typeof useInstead
  export const appendFile: typeof useInstead
  export const appendFileSync: typeof useInstead
  export const existsSync: typeof useInstead
  export const mkdir: typeof useInstead
  export const mkdirSync: typeof useInstead
  export const readdir: typeof useInstead
  export const readdirSync: typeof useInstead
  export const stat: typeof useInstead
  export const statSync: typeof useInstead
  export const rm: typeof useInstead
  export const rmSync: typeof useInstead
  export const unlink: typeof useInstead
  export const unlinkSync: typeof useInstead
  export const createReadStream: typeof useInstead
  export const createWriteStream: typeof useInstead
  export const promises: typeof useInstead
}

declare module 'fs/promises' {
  const useInstead: {
    readonly fix:
      'File system: use const fs = yield* FileSystem.FileSystem from "effect/FileSystem"; provide NodeFileSystem.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const readFile: typeof useInstead
  export const writeFile: typeof useInstead
  export const appendFile: typeof useInstead
  export const readdir: typeof useInstead
  export const stat: typeof useInstead
  export const lstat: typeof useInstead
  export const mkdir: typeof useInstead
  export const rm: typeof useInstead
  export const unlink: typeof useInstead
  export const copyFile: typeof useInstead
  export const rename: typeof useInstead
  export const realpath: typeof useInstead
  export const open: typeof useInstead
}

declare module 'path' {
  const useInstead: {
    readonly fix:
      'Path operations: use const path = yield* Path.Path from "effect/Path"; provide NodePath.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const join: typeof useInstead
  export const resolve: typeof useInstead
  export const dirname: typeof useInstead
  export const basename: typeof useInstead
  export const extname: typeof useInstead
  export const normalize: typeof useInstead
  export const relative: typeof useInstead
  export const parse: typeof useInstead
  export const format: typeof useInstead
  export const isAbsolute: typeof useInstead
  export const sep: typeof useInstead
  export const delimiter: typeof useInstead
  export const posix: typeof useInstead
  export const win32: typeof useInstead
}

declare module 'child_process' {
  const useInstead: {
    readonly fix:
      'Child processes: use ChildProcessSpawner and ChildProcess from "effect/process"; provide NodeChildProcessSpawner.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const spawn: typeof useInstead
  export const spawnSync: typeof useInstead
  export const exec: typeof useInstead
  export const execSync: typeof useInstead
  export const execFile: typeof useInstead
  export const execFileSync: typeof useInstead
  export const fork: typeof useInstead
}

declare module 'url' {
  const useInstead: {
    readonly fix:
      'URLs: use global URL and URLSearchParams, or const path = yield* Path.Path from "effect/Path" with path.fromFileUrl(url) / path.toFileUrl(path); provide NodePath.layer from "@effect/platform-node" once, in a platform file.'
  }
  export default useInstead
  export const fileURLToPath: typeof useInstead
  export const pathToFileURL: typeof useInstead
  export const format: typeof useInstead
  export const parse: typeof useInstead
  export const resolve: typeof useInstead
  export const URL: typeof useInstead
  export const URLSearchParams: typeof useInstead
}

declare module 'timers' {
  const useInstead: {
    readonly fix:
      'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  }
  export default useInstead
  export const setTimeout: typeof useInstead
  export const clearTimeout: typeof useInstead
  export const setInterval: typeof useInstead
  export const clearInterval: typeof useInstead
  export const setImmediate: typeof useInstead
  export const clearImmediate: typeof useInstead
}

declare module 'timers/promises' {
  const useInstead: {
    readonly fix:
      'Timers: use Effect.sleep(Duration.millis(ms)) and Effect.repeat(effect, Schedule.spaced(Duration.millis(ms))) from "effect", with Duration from "effect/Duration" and Schedule from "effect/Schedule"; read time through Clock.currentTimeMillis from "effect/Clock".'
  }
  export default useInstead
  export const setTimeout: typeof useInstead
  export const setInterval: typeof useInstead
  export const setImmediate: typeof useInstead
}

declare module 'os' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Effect 4 has no node:os replacement; read environment values through Config.String from "effect/Config", or isolate node:os in a platform file and add that file to the lint rule platformFiles option.'
  }
  export default useInstead
  export const platform: typeof useInstead
  export const arch: typeof useInstead
  export const homedir: typeof useInstead
  export const tmpdir: typeof useInstead
  export const hostname: typeof useInstead
  export const cpus: typeof useInstead
  export const totalmem: typeof useInstead
  export const freemem: typeof useInstead
  export const networkInterfaces: typeof useInstead
  export const userInfo: typeof useInstead
  export const EOL: typeof useInstead
  export const endianness: typeof useInstead
  export const release: typeof useInstead
  export const type: typeof useInstead
  export const uptime: typeof useInstead
  export const loadavg: typeof useInstead
  export const constants: typeof useInstead
}

declare module 'module' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Effect 4 has no node:module replacement; use ES module imports and import.meta, or isolate node:module in a platform file and add that file to the lint rule platformFiles option.'
  }
  export default useInstead
  export const createRequire: typeof useInstead
  export const builtinModules: typeof useInstead
  export const isBuiltin: typeof useInstead
  export const register: typeof useInstead
  export const syncBuiltinESMExports: typeof useInstead
  export const findSourceMap: typeof useInstead
  export const SourceMap: typeof useInstead
  export const Module: typeof useInstead
}

declare module 'buffer' {
  const useInstead: {
    readonly fix:
      'Binary data: use Uint8Array and TextEncoder/TextDecoder, and encode hex or base64 with Hex or Base64 from "effect/encoding".'
  }
  export default useInstead
  export const Buffer: typeof useInstead
  export const SlowBuffer: typeof useInstead
  export const kMaxLength: typeof useInstead
  export const constants: typeof useInstead
  export const atob: typeof useInstead
  export const btoa: typeof useInstead
  export const isUtf8: typeof useInstead
  export const transcode: typeof useInstead
  export const Blob: typeof useInstead
  export const File: typeof useInstead
  export const resolveObjectURL: typeof useInstead
}

declare module 'console' {
  const useInstead: {
    readonly fix: 'Console output: use const console = yield* Console.Console from "effect/Console".'
  }
  export default useInstead
  export const Console: typeof useInstead
  export const log: typeof useInstead
  export const error: typeof useInstead
  export const warn: typeof useInstead
  export const info: typeof useInstead
  export const debug: typeof useInstead
  export const trace: typeof useInstead
  export const assert: typeof useInstead
  export const dir: typeof useInstead
  export const table: typeof useInstead
  export const time: typeof useInstead
  export const timeEnd: typeof useInstead
  export const count: typeof useInstead
  export const countReset: typeof useInstead
  export const group: typeof useInstead
  export const groupEnd: typeof useInstead
}

declare module 'process' {
  const useInstead: {
    readonly fix:
      'Node is not reachable from source. Process capabilities: use Stdio.Stdio from "effect/Stdio" for arguments and standard I/O, Config.String from "effect/Config" for environment, and Clock.currentTimeMillis from "effect/Clock" for time; isolate the rest in a platform file.'
  }
  export default useInstead
  export const argv: typeof useInstead
  export const env: typeof useInstead
  export const exit: typeof useInstead
  export const cwd: typeof useInstead
  export const chdir: typeof useInstead
  export const nextTick: typeof useInstead
  export const platform: typeof useInstead
  export const arch: typeof useInstead
  export const version: typeof useInstead
  export const versions: typeof useInstead
  export const pid: typeof useInstead
  export const ppid: typeof useInstead
  export const stdin: typeof useInstead
  export const stdout: typeof useInstead
  export const stderr: typeof useInstead
  export const hrtime: typeof useInstead
  export const memoryUsage: typeof useInstead
  export const uptime: typeof useInstead
  export const umask: typeof useInstead
  export const kill: typeof useInstead
  export const abort: typeof useInstead
  export const title: typeof useInstead
  export const execArgv: typeof useInstead
  export const execPath: typeof useInstead
  export const release: typeof useInstead
  export const features: typeof useInstead
}

declare module 'stream' {
  const useInstead: {
    readonly fix: 'Streams: use import * as Stream from "effect/Stream" or the Web ReadableStream/WritableStream APIs.'
  }
  export default useInstead
  export const Stream: typeof useInstead
  export const Readable: typeof useInstead
  export const Writable: typeof useInstead
  export const Duplex: typeof useInstead
  export const Transform: typeof useInstead
  export const PassThrough: typeof useInstead
  export const pipeline: typeof useInstead
  export const finished: typeof useInstead
  export const addAbortSignal: typeof useInstead
  export const isReadable: typeof useInstead
  export const isWritable: typeof useInstead
  export const compose: typeof useInstead
}

declare module 'stream/promises' {
  const useInstead: {
    readonly fix: 'Streams: use import * as Stream from "effect/Stream" or the Web ReadableStream/WritableStream APIs.'
  }
  export default useInstead
  export const pipeline: typeof useInstead
  export const finished: typeof useInstead
}
