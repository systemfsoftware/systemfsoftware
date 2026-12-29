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
      'use `Digest.Digest` from "effect/crypto/Digest", `Mac.Mac` from "effect/crypto/Mac", `Signature.Signature` from "effect/crypto/Signature", `KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", `Kdf.Kdf` from "effect/crypto/Kdf", `Aead.Aead` from "effect/crypto/Aead", `Cipher.Cipher` from "effect/crypto/Cipher", and `SecureRandom.SecureRandom` from "effect/crypto/SecureRandom"; encode hex and base64 with `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'
  }
  export default useInstead
  const digestFix: {
    readonly fix:
      '`const digest = yield* Digest.Digest` from "effect/crypto/Digest", then `yield* digest.digestHex(Digest.sha256, bytes)`; provide `NodeCrypto.layerDigest` from "@effect/platform-node" once, in the platform file'
  }
  const macFix: {
    readonly fix:
      '`const mac = yield* Mac.Mac` from "effect/crypto/Mac"; `const key = yield* Mac.key(Mac.hmacSha256, secretBytes)` for an existing secret (or `yield* mac.generateKey(Mac.hmacSha256)` for a new key); then `yield* mac.sign(key, bytes)` or `yield* mac.verify(key, tag, bytes)`; provide `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file'
  }
  const timingSafeFix: {
    readonly fix: 'use `Mac.timingSafeEqual(a, b)` from "effect/crypto/Mac"'
  }
  const randomBytesFix: {
    readonly fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(size)`; encode with `Hex.encode` or `Base64.encode` from "effect/encoding"; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'
  }
  const randomFillFix: {
    readonly fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(view.byteLength)` and copy into `view`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'
  }
  const randomIntFix: {
    readonly fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.intBetween(min, max)`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'
  }
  const uuidFix: {
    readonly fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV4()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'
  }
  const uuidV7Fix: {
    readonly fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV7()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'
  }
  const kdfPbkdf2Fix: {
    readonly fix:
      '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.pbkdf2Sha256, secret, { salt, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'
  }
  const kdfScryptFix: {
    readonly fix:
      'Effect 4 has no scrypt; for new hashes use `const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf" with `yield* kdf.derive(Kdf.argon2id(), secret, { salt, length })`, and isolate stored scrypt hashes in a platform file; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'
  }
  const kdfArgon2Fix: {
    readonly fix:
      '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.argon2id(), secret, { salt, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'
  }
  const kdfHkdfFix: {
    readonly fix:
      '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.hkdfSha256, secret, { salt, info, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'
  }
  const signatureFix: {
    readonly fix:
      '`const signature = yield* Signature.Signature` from "effect/crypto/Signature", then `yield* signature.sign(privateKey, data)` or `yield* signature.verify(publicKey, tag, data)` with an algorithm such as `Signature.ed25519`; provide `NodeCrypto.layerSignature` from "@effect/platform-node" once, in the platform file'
  }
  const keyPairFix: {
    readonly fix:
      '`const signature = yield* Signature.Signature` from "effect/crypto/Signature" with `yield* signature.generateKeyPair(Signature.ed25519)`, or `const keyAgreement = yield* KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement" with `yield* keyAgreement.generateKeyPair(KeyAgreement.x25519)`; provide `NodeCrypto.layerSignature` or `NodeCrypto.layerKeyAgreement` from "@effect/platform-node" once, in the platform file'
  }
  const keyAgreementFix: {
    readonly fix:
      '`const keyAgreement = yield* KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", then `yield* keyAgreement.deriveSharedSecret(privateKey, publicKey)` with `KeyAgreement.x25519` or an ECDH curve such as `KeyAgreement.ecdhP256`; provide `NodeCrypto.layerKeyAgreement` from "@effect/platform-node" once, in the platform file'
  }
  const aeadCipherFix: {
    readonly fix:
      '`const aead = yield* Aead.Aead` from "effect/crypto/Aead" with `Aead.aes256Gcm` and `yield* aead.encrypt(key, bytes, { nonce })` / `decrypt`, or `const cipher = yield* Cipher.Cipher` from "effect/crypto/Cipher" with `Cipher.aes256Ctr` or `Cipher.aes256Cbc` and `yield* cipher.encrypt(key, bytes, { iv })` / `decrypt`; provide `NodeCrypto.layerAead` or `NodeCrypto.layerCipher` from "@effect/platform-node" once, in the platform file'
  }
  const secretKeyFix: {
    readonly fix:
      '`const key = yield* Mac.key(Mac.hmacSha256, bytes)` from "effect/crypto/Mac", `yield* Aead.key(Aead.aes256Gcm, bytes)` from "effect/crypto/Aead", or `yield* Cipher.key(Cipher.aes256Cbc, bytes)` from "effect/crypto/Cipher"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'
  }
  const keyFormatFix: {
    readonly fix:
      '`const key = yield* KeyFormat.decodePrivate(KeyFormat.pkcs8, Signature.ed25519, bytes)` or `KeyFormat.decodePublic(KeyFormat.spki, Signature.ed25519, bytes)` from "effect/crypto/KeyFormat" (and `KeyFormat.decodeSecret` for symmetric keys); provide `NodeCrypto.layerSignature` from "@effect/platform-node" once, in the platform file'
  }
  const keyWrapFix: {
    readonly fix:
      'Effect 4 has no raw RSA encryption/decryption API; `KeyWrap.KeyWrap` from "effect/crypto/KeyWrap" with `KeyWrap.rsaOaepSha256` wraps keys via `wrap`/`unwrap`; isolate raw RSA encryption in a platform file and provide `NodeCrypto.layerKeyWrap` from "@effect/platform-node" once, in the platform file'
  }
  const generateKeyFix: {
    readonly fix:
      '`const aead = yield* Aead.Aead` and `yield* aead.generateKey(Aead.aes256Gcm)` (or `Cipher.Cipher.generateKey`, `Mac.Mac.generateKey`, or `KeyWrap.KeyWrap.generateKey`) from "effect/crypto"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'
  }
  const noReplacementFix: {
    readonly fix:
      "Effect 4 has no replacement for this node:crypto export; isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option"
  }
  export const argon2: typeof kdfArgon2Fix
  export const argon2Sync: typeof kdfArgon2Fix
  export const Certificate: typeof noReplacementFix
  export const checkPrime: typeof noReplacementFix
  export const checkPrimeSync: typeof noReplacementFix
  export const Cipheriv: typeof aeadCipherFix
  export const createCipheriv: typeof aeadCipherFix
  export const createDecipheriv: typeof aeadCipherFix
  export const createDiffieHellman: typeof keyAgreementFix
  export const createDiffieHellmanGroup: typeof keyAgreementFix
  export const createECDH: typeof keyAgreementFix
  export const createHash: typeof digestFix
  export const createHmac: typeof macFix
  export const createPrivateKey: typeof keyFormatFix
  export const createPublicKey: typeof keyFormatFix
  export const createSecretKey: typeof secretKeyFix
  export const createSign: typeof signatureFix
  export const createVerify: typeof signatureFix
  export const Decipheriv: typeof aeadCipherFix
  export const decapsulate: typeof noReplacementFix
  export const DiffieHellman: typeof keyAgreementFix
  export const DiffieHellmanGroup: typeof keyAgreementFix
  export const diffieHellman: typeof keyAgreementFix
  export const ECDH: typeof keyAgreementFix
  export const encapsulate: typeof noReplacementFix
  export const fips: typeof noReplacementFix
  export const generateKey: typeof generateKeyFix
  export const generateKeyPair: typeof keyPairFix
  export const generateKeyPairSync: typeof keyPairFix
  export const generateKeySync: typeof generateKeyFix
  export const generatePrime: typeof noReplacementFix
  export const generatePrimeSync: typeof noReplacementFix
  export const getCipherInfo: typeof noReplacementFix
  export const getCiphers: typeof noReplacementFix
  export const getCurves: typeof noReplacementFix
  export const getDiffieHellman: typeof keyAgreementFix
  export const getFips: typeof noReplacementFix
  export const getHashes: typeof noReplacementFix
  export const getRandomValues: typeof randomFillFix
  export const hash: typeof digestFix
  export const Hash: typeof digestFix
  export const hkdf: typeof kdfHkdfFix
  export const hkdfSync: typeof kdfHkdfFix
  export const Hmac: typeof macFix
  export const KeyObject: typeof keyFormatFix
  export const pbkdf2: typeof kdfPbkdf2Fix
  export const pbkdf2Sync: typeof kdfPbkdf2Fix
  export const privateDecrypt: typeof keyWrapFix
  export const privateEncrypt: typeof keyWrapFix
  export const pseudoRandomBytes: typeof randomBytesFix
  export const publicDecrypt: typeof keyWrapFix
  export const publicEncrypt: typeof keyWrapFix
  export const randomBytes: typeof randomBytesFix
  export const randomFill: typeof randomFillFix
  export const randomFillSync: typeof randomFillFix
  export const randomInt: typeof randomIntFix
  export const randomUUID: typeof uuidFix
  export const randomUUIDv7: typeof uuidV7Fix
  export const scrypt: typeof kdfScryptFix
  export const scryptSync: typeof kdfScryptFix
  export const secureHeapUsed: typeof noReplacementFix
  export const setEngine: typeof noReplacementFix
  export const setFips: typeof noReplacementFix
  export const Sign: typeof signatureFix
  export const sign: typeof signatureFix
  export const subtle: typeof useInstead
  export const timingSafeEqual: typeof timingSafeFix
  export const Verify: typeof signatureFix
  export const verify: typeof signatureFix
  export const webcrypto: typeof useInstead
  export const X509Certificate: typeof noReplacementFix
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
  export * from 'node:crypto'
  export { default } from 'node:crypto'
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
