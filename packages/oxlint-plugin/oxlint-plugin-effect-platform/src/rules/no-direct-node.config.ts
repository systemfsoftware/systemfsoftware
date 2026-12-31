import type { OptionsFromSchema } from '@systemfsoftware/oxlint-rule-options'
import { isRecord, stringArrayOption } from '@systemfsoftware/oxlint-rule-options'

import { BARE_NODE_BUILTIN } from './node-runtime-needs-engines.config.js'

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    platformFiles: { type: 'array', items: { type: 'string' } },
  },
  additionalProperties: true,
} as const

const DEFAULTS = { platformFiles: [] }

export type Options = OptionsFromSchema<typeof OPTIONS_SCHEMA, keyof typeof DEFAULTS>

export const DEFAULT_OPTIONS: Options = DEFAULTS

const DEFAULT_OPTIONS_LIST: Options[] = [DEFAULT_OPTIONS]

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  return { platformFiles: stringArrayOption(record['platformFiles'], DEFAULT_OPTIONS.platformFiles) }
}

export interface Guidance {
  readonly expected: string
  readonly fix: string
}

export interface Verdict extends Guidance {
  readonly name: string
  readonly actual: string
}

export const DIRECT_NODE_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

const DIGEST_FIX =
  '`const digest = yield* Digest.Digest` from "effect/crypto/Digest", then `yield* digest.digestHex(Digest.sha256, bytes)`; provide `NodeCrypto.layerDigest` from "@effect/platform-node" once, in the platform file'

const MAC_FIX =
  '`const mac = yield* Mac.Mac` from "effect/crypto/Mac"; `const key = yield* Mac.key(Mac.hmacSha256, secretBytes)` for an existing secret (or `yield* mac.generateKey(Mac.hmacSha256)` for a new key); then `yield* mac.sign(key, bytes)` or `yield* mac.verify(key, tag, bytes)`; provide `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file'

const SECURE_RANDOM_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(size)`; encode with `Hex.encode` or `Base64.encode` from "effect/encoding"; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const UUID_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV4()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const GET_RANDOM_VALUES_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(view.byteLength)` and copy into `view`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const RANDOM_INT_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.intBetween(min, max)`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const UUID_V7_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV7()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const KDF_PBKDF2_FIX =
  '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.pbkdf2Sha256, secret, { salt, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'

const KDF_SCRYPT_FIX =
  'Effect 4 has no scrypt; for new hashes use `const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf" with `yield* kdf.derive(Kdf.argon2id(), secret, { salt, length })`, and isolate stored scrypt hashes in a platform file; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'

const KDF_ARGON2_FIX =
  '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.argon2id(), secret, { salt, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'

const KDF_HKDF_FIX =
  '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.hkdfSha256, secret, { salt, info, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file'

const SIGNATURE_FIX =
  '`const signature = yield* Signature.Signature` from "effect/crypto/Signature", then `yield* signature.sign(privateKey, data)` or `yield* signature.verify(publicKey, tag, data)` with an algorithm such as `Signature.ed25519`; provide `NodeCrypto.layerSignature` from "@effect/platform-node" once, in the platform file'

const KEY_PAIR_FIX =
  '`const signature = yield* Signature.Signature` from "effect/crypto/Signature" with `yield* signature.generateKeyPair(Signature.ed25519)`, or `const keyAgreement = yield* KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement" with `yield* keyAgreement.generateKeyPair(KeyAgreement.x25519)`; provide `NodeCrypto.layerSignature` or `NodeCrypto.layerKeyAgreement` from "@effect/platform-node" once, in the platform file'

const KEY_AGREEMENT_FIX =
  '`const keyAgreement = yield* KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", then `yield* keyAgreement.deriveSharedSecret(privateKey, publicKey)` with `KeyAgreement.x25519` or an ECDH curve such as `KeyAgreement.ecdhP256`; provide `NodeCrypto.layerKeyAgreement` from "@effect/platform-node" once, in the platform file'

const AEAD_CIPHER_FIX =
  '`const aead = yield* Aead.Aead` from "effect/crypto/Aead" with `Aead.aes256Gcm` and `yield* aead.encrypt(key, bytes, { nonce })` / `decrypt`, or `const cipher = yield* Cipher.Cipher` from "effect/crypto/Cipher" with `Cipher.aes256Ctr` or `Cipher.aes256Cbc` and `yield* cipher.encrypt(key, bytes, { iv })` / `decrypt`; provide `NodeCrypto.layerAead` or `NodeCrypto.layerCipher` from "@effect/platform-node" once, in the platform file'

const SECRET_KEY_FIX =
  '`const key = yield* Mac.key(Mac.hmacSha256, bytes)` from "effect/crypto/Mac", `yield* Aead.key(Aead.aes256Gcm, bytes)` from "effect/crypto/Aead", or `yield* Cipher.key(Cipher.aes256Cbc, bytes)` from "effect/crypto/Cipher"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'

const KEY_FORMAT_FIX =
  '`const key = yield* KeyFormat.decodePrivate(KeyFormat.pkcs8, Signature.ed25519, bytes)` or `KeyFormat.decodePublic(KeyFormat.spki, Signature.ed25519, bytes)` from "effect/crypto/KeyFormat" (and `KeyFormat.decodeSecret` for symmetric keys); provide `NodeCrypto.layerSignature` from "@effect/platform-node" once, in the platform file'

const KEY_WRAP_FIX =
  'Effect 4 has no raw RSA encryption/decryption API; `KeyWrap.KeyWrap` from "effect/crypto/KeyWrap" with `KeyWrap.rsaOaepSha256` wraps keys via `wrap`/`unwrap`; isolate raw RSA encryption in a platform file and provide `NodeCrypto.layerKeyWrap` from "@effect/platform-node" once, in the platform file'

const GENERATE_KEY_FIX =
  '`const aead = yield* Aead.Aead` and `yield* aead.generateKey(Aead.aes256Gcm)` (or `Cipher.Cipher.generateKey`, `Mac.Mac.generateKey`, or `KeyWrap.KeyWrap.generateKey`) from "effect/crypto"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'

const CRYPTO_NO_REPLACEMENT_FIX =
  "Effect 4 has no replacement for this node:crypto export; isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option"

const CRYPTO_SERVICES_EXPECTED =
  'crypto through the Effect crypto services: Digest, Mac, Signature, KeyAgreement, Kdf, Aead, Cipher, and SecureRandom'

const CRYPTO_SERVICES_FIX =
  'use `Digest.Digest` from "effect/crypto/Digest", `Mac.Mac` from "effect/crypto/Mac", `Signature.Signature` from "effect/crypto/Signature", `KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", `Kdf.Kdf` from "effect/crypto/Kdf", `Aead.Aead` from "effect/crypto/Aead", `Cipher.Cipher` from "effect/crypto/Cipher", and `SecureRandom.SecureRandom` from "effect/crypto/SecureRandom"; encode hex and base64 with `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file'

const FILE_SYSTEM_GUIDANCE: Guidance = {
  expected: 'file system access through the FileSystem service',
  fix:
    '`const fs = yield* FileSystem.FileSystem` from "effect/FileSystem"; provide `NodeFileSystem.layer` from "@effect/platform-node" once, in the platform file',
}

const PATH_GUIDANCE: Guidance = {
  expected: 'path operations through the Path service',
  fix:
    '`const path = yield* Path.Path` from "effect/Path"; provide `NodePath.layer` from "@effect/platform-node" once, in the platform file',
}

const TIMERS_GUIDANCE: Guidance = {
  expected: 'time and scheduling through the Clock service and Effect.sleep',
  fix:
    'use `Effect.sleep(Duration.millis(ms))` and `Effect.repeat(effect, Schedule.spaced(Duration.millis(ms)))` from "effect", with `Duration` from "effect/Duration" and `Schedule` from "effect/Schedule"; read time through `Clock.currentTimeMillis` from "effect/Clock"',
}

export const DIGEST_GUIDANCE: Guidance = {
  expected: 'hashing through the Digest service',
  fix: DIGEST_FIX,
}

const MAC_GUIDANCE: Guidance = {
  expected: 'HMAC signing and verification through the Mac service',
  fix: MAC_FIX,
}

const TIMING_SAFE_GUIDANCE: Guidance = {
  expected: 'constant-time comparison through Mac.timingSafeEqual',
  fix: 'use `Mac.timingSafeEqual(a, b)` from "effect/crypto/Mac"',
}

const KDF_PBKDF2_GUIDANCE: Guidance = {
  expected: 'key derivation through the Kdf service',
  fix: KDF_PBKDF2_FIX,
}

const KDF_SCRYPT_GUIDANCE: Guidance = {
  expected: 'no scrypt replacement; new key derivation through the Kdf service',
  fix: KDF_SCRYPT_FIX,
}

const KDF_ARGON2_GUIDANCE: Guidance = {
  expected: 'Argon2id key derivation through the Kdf service',
  fix: KDF_ARGON2_FIX,
}

const KDF_HKDF_GUIDANCE: Guidance = {
  expected: 'HKDF key derivation through the Kdf service',
  fix: KDF_HKDF_FIX,
}

const SIGNATURE_GUIDANCE: Guidance = {
  expected: 'digital signing and verification through the Signature service',
  fix: SIGNATURE_FIX,
}

const KEY_PAIR_GUIDANCE: Guidance = {
  expected: 'key pair generation through the Signature or KeyAgreement service',
  fix: KEY_PAIR_FIX,
}

const KEY_AGREEMENT_GUIDANCE: Guidance = {
  expected: 'key agreement through the KeyAgreement service',
  fix: KEY_AGREEMENT_FIX,
}

const AEAD_CIPHER_GUIDANCE: Guidance = {
  expected: 'authenticated encryption through the Aead service, or unauthenticated AES-CTR/CBC through Cipher',
  fix: AEAD_CIPHER_FIX,
}

const SECRET_KEY_GUIDANCE: Guidance = {
  expected: 'symmetric keys through the target crypto service key constructors',
  fix: SECRET_KEY_FIX,
}

const KEY_FORMAT_GUIDANCE: Guidance = {
  expected: 'encoded asymmetric or symmetric keys through KeyFormat',
  fix: KEY_FORMAT_FIX,
}

const KEY_WRAP_GUIDANCE: Guidance = {
  expected: 'no raw RSA encryption/decryption replacement; key wrapping through the KeyWrap service',
  fix: KEY_WRAP_FIX,
}

const GENERATE_KEY_GUIDANCE: Guidance = {
  expected: 'generated keys through the target crypto service',
  fix: GENERATE_KEY_FIX,
}

const CRYPTO_NO_REPLACEMENT_GUIDANCE: Guidance = {
  expected: 'no direct node:crypto access; Effect 4 has no replacement for this export',
  fix: CRYPTO_NO_REPLACEMENT_FIX,
}

const RANDOM_BYTES_GUIDANCE: Guidance = {
  expected: 'cryptographically secure random bytes through the SecureRandom service',
  fix: SECURE_RANDOM_FIX,
}

const GET_RANDOM_VALUES_GUIDANCE: Guidance = {
  expected: 'cryptographically secure random bytes through the SecureRandom service',
  fix: GET_RANDOM_VALUES_FIX,
}

const RANDOM_UUID_GUIDANCE: Guidance = {
  expected: 'a UUID through the SecureRandom service',
  fix: UUID_FIX,
}

const RANDOM_UUID_V7_GUIDANCE: Guidance = {
  expected: 'a UUIDv7 through the SecureRandom service',
  fix: UUID_V7_FIX,
}

const RANDOM_INT_GUIDANCE: Guidance = {
  expected: 'a uniform random integer through the SecureRandom service',
  fix: RANDOM_INT_FIX,
}

export const CRYPTO_MEMBER_GUIDANCE: Readonly<Record<string, Guidance>> = {
  argon2: KDF_ARGON2_GUIDANCE,
  argon2Sync: KDF_ARGON2_GUIDANCE,
  Certificate: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  checkPrime: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  checkPrimeSync: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  Cipheriv: AEAD_CIPHER_GUIDANCE,
  createCipheriv: AEAD_CIPHER_GUIDANCE,
  createDecipheriv: AEAD_CIPHER_GUIDANCE,
  createDiffieHellman: KEY_AGREEMENT_GUIDANCE,
  createDiffieHellmanGroup: KEY_AGREEMENT_GUIDANCE,
  createECDH: KEY_AGREEMENT_GUIDANCE,
  createHash: DIGEST_GUIDANCE,
  createHmac: MAC_GUIDANCE,
  createPrivateKey: KEY_FORMAT_GUIDANCE,
  createPublicKey: KEY_FORMAT_GUIDANCE,
  createSecretKey: SECRET_KEY_GUIDANCE,
  createSign: SIGNATURE_GUIDANCE,
  createVerify: SIGNATURE_GUIDANCE,
  Decipheriv: AEAD_CIPHER_GUIDANCE,
  decapsulate: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  DiffieHellman: KEY_AGREEMENT_GUIDANCE,
  DiffieHellmanGroup: KEY_AGREEMENT_GUIDANCE,
  diffieHellman: KEY_AGREEMENT_GUIDANCE,
  ECDH: KEY_AGREEMENT_GUIDANCE,
  encapsulate: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  fips: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  generateKey: GENERATE_KEY_GUIDANCE,
  generateKeyPair: KEY_PAIR_GUIDANCE,
  generateKeyPairSync: KEY_PAIR_GUIDANCE,
  generateKeySync: GENERATE_KEY_GUIDANCE,
  generatePrime: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  generatePrimeSync: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getCipherInfo: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getCiphers: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getCurves: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getDiffieHellman: KEY_AGREEMENT_GUIDANCE,
  getFips: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getHashes: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  getRandomValues: GET_RANDOM_VALUES_GUIDANCE,
  hash: DIGEST_GUIDANCE,
  Hash: DIGEST_GUIDANCE,
  hkdf: KDF_HKDF_GUIDANCE,
  hkdfSync: KDF_HKDF_GUIDANCE,
  Hmac: MAC_GUIDANCE,
  KeyObject: KEY_FORMAT_GUIDANCE,
  pbkdf2: KDF_PBKDF2_GUIDANCE,
  pbkdf2Sync: KDF_PBKDF2_GUIDANCE,
  privateDecrypt: KEY_WRAP_GUIDANCE,
  privateEncrypt: KEY_WRAP_GUIDANCE,
  pseudoRandomBytes: RANDOM_BYTES_GUIDANCE,
  publicDecrypt: KEY_WRAP_GUIDANCE,
  publicEncrypt: KEY_WRAP_GUIDANCE,
  randomBytes: RANDOM_BYTES_GUIDANCE,
  randomFill: GET_RANDOM_VALUES_GUIDANCE,
  randomFillSync: GET_RANDOM_VALUES_GUIDANCE,
  randomInt: RANDOM_INT_GUIDANCE,
  randomUUID: RANDOM_UUID_GUIDANCE,
  randomUUIDv7: RANDOM_UUID_V7_GUIDANCE,
  scrypt: KDF_SCRYPT_GUIDANCE,
  scryptSync: KDF_SCRYPT_GUIDANCE,
  secureHeapUsed: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  setEngine: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  setFips: CRYPTO_NO_REPLACEMENT_GUIDANCE,
  Sign: SIGNATURE_GUIDANCE,
  sign: SIGNATURE_GUIDANCE,
  subtle: { expected: CRYPTO_SERVICES_EXPECTED, fix: CRYPTO_SERVICES_FIX },
  timingSafeEqual: TIMING_SAFE_GUIDANCE,
  Verify: SIGNATURE_GUIDANCE,
  verify: SIGNATURE_GUIDANCE,
  webcrypto: { expected: CRYPTO_SERVICES_EXPECTED, fix: CRYPTO_SERVICES_FIX },
  X509Certificate: CRYPTO_NO_REPLACEMENT_GUIDANCE,
}

export const CRYPTO_MODULE_GUIDANCE: Guidance = {
  expected: CRYPTO_SERVICES_EXPECTED,
  fix: CRYPTO_SERVICES_FIX,
}

export const CRYPTO_SUBTLE_GUIDANCE: Guidance = {
  expected: CRYPTO_SERVICES_EXPECTED,
  fix: CRYPTO_SERVICES_FIX,
}

export const NODE_MODULE_GUIDANCE: Readonly<Record<string, Guidance>> = {
  buffer: {
    expected: 'binary data through Uint8Array and TextEncoder/TextDecoder, with hex and base64 through effect/encoding',
    fix:
      'use `Uint8Array` and `TextEncoder`/`TextDecoder`, and encode or decode with `Hex` or `Base64` from "effect/encoding"',
  },
  child_process: {
    expected: 'child processes through the ChildProcessSpawner service and ChildProcess',
    fix:
      '`import { ChildProcess, ChildProcessSpawner } from "effect/process"`, then `const spawner = yield* ChildProcessSpawner.ChildProcessSpawner` and `ChildProcess.make(...)`; provide `NodeChildProcessSpawner.layer` from "@effect/platform-node" once, in the platform file',
  },
  console: {
    expected: 'console output through the Console service',
    fix: '`const console = yield* Console.Console` from "effect/Console"',
  },
  crypto: CRYPTO_MODULE_GUIDANCE,
  fs: FILE_SYSTEM_GUIDANCE,
  'fs/promises': FILE_SYSTEM_GUIDANCE,
  module: {
    expected: 'no direct node:module access; Effect 4 has no replacement for node:module',
    fix:
      "use ES module imports and `import.meta`; if `node:module` is truly required, isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option",
  },
  os: {
    expected: 'no direct node:os access; Effect 4 has no replacement for node:os',
    fix:
      'read environment values through `Config.String` from "effect/Config"; for anything else isolate `node:os` in a platform file and add that file\'s repo-relative path to this rule\'s `platformFiles` option',
  },
  path: PATH_GUIDANCE,
  'path/posix': PATH_GUIDANCE,
  'path/win32': PATH_GUIDANCE,
  process: {
    expected: 'process capabilities through Effect services',
    fix:
      'use `Stdio.Stdio` from "effect/Stdio" for arguments and standard I/O, `Config.String` from "effect/Config" for environment, and `Clock.currentTimeMillis` from "effect/Clock" for time; isolate any remaining Node process call in a platform file and add that file to this rule\'s `platformFiles` option',
  },
  stream: {
    expected: 'streams through the Stream module or Web Streams',
    fix: 'use `import * as Stream from "effect/Stream"` or the Web `ReadableStream`/`WritableStream` APIs',
  },
  'stream/promises': {
    expected: 'streams through the Stream module or Web Streams',
    fix: 'use `import * as Stream from "effect/Stream"` or the Web `ReadableStream`/`WritableStream` APIs',
  },
  timers: TIMERS_GUIDANCE,
  'timers/promises': TIMERS_GUIDANCE,
  url: {
    expected: 'URLs through the Web URL and URLSearchParams globals, and file URLs through the Path service',
    fix:
      'use global `URL` and `URLSearchParams`, or `const path = yield* Path.Path` from "effect/Path" and `yield* path.fromFileUrl(url)` or `yield* path.toFileUrl(path)`',
  },
}

export const LIBRARY_GUIDANCE: ReadonlyArray<readonly [string, Guidance]> = [
  ['@noble/hashes', DIGEST_GUIDANCE],
  ['crypto-js', {
    expected: 'hashing through the Digest service, HMAC through the Mac service, and encryption through effect/crypto',
    fix:
      'use `Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)`, `Mac.Mac` from "effect/crypto/Mac", `Aead` and `Cipher` from "effect/crypto", and `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
  }],
  ['js-sha256', DIGEST_GUIDANCE],
  ['hash.js', {
    expected: 'hashing through the Digest service and HMAC through the Mac service',
    fix:
      'use `const digest = yield* Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)` and `const mac = yield* Mac.Mac` from "effect/crypto/Mac"; provide `NodeCrypto.layerDigest` and `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file',
  }],
  ['@std/encoding', {
    expected: 'encoding through effect/encoding',
    fix: 'use `Hex.encode`/`Hex.decode` or `Base64.encode`/`Base64.decode` from "effect/encoding"',
  }],
  ['@std/fs', FILE_SYSTEM_GUIDANCE],
  ['@std/path', PATH_GUIDANCE],
  ['@std/streams', {
    expected: 'streams through the Stream module',
    fix: 'use `import * as Stream from "effect/Stream"`',
  }],
]

export const isPlatformFile = (filename: string, platformFiles: readonly string[]): boolean => {
  const candidate = filename.replaceAll('\\', '/')
  return platformFiles.some((file) => {
    const normalized = file.replaceAll('\\', '/')
    return candidate === normalized || candidate.endsWith(`/${normalized}`)
  })
}

export const nodeBuiltinModuleOf = (specifier: string): string | null => {
  if (specifier.startsWith('node:')) return specifier.slice('node:'.length)
  return BARE_NODE_BUILTIN.test(specifier) ? specifier : null
}

export const libraryGuidanceOf = (specifier: string): Guidance | null =>
  LIBRARY_GUIDANCE.find(([name]) => specifier === name || specifier.startsWith(`${name}/`))?.[1] ?? null

export const moduleGuidanceOf = (module: string): Guidance => {
  const direct = NODE_MODULE_GUIDANCE[module]
  if (direct !== undefined) return direct
  const base = module.split('/')[0] ?? module
  const inherited = NODE_MODULE_GUIDANCE[base]
  if (inherited !== undefined) return inherited
  return {
    expected: `no direct node:${module} access`,
    fix:
      `use the matching Effect service from "effect" or a Web Standard API; if Effect 4 has no replacement for node:${module}, isolate it in a platform file and add that file's repo-relative path to this rule's \`platformFiles\` option`,
  }
}

export const memberGuidanceOf = (module: string, member: string | null): Guidance => {
  if (member !== null && (module === 'crypto' || module.startsWith('crypto/'))) {
    const memberGuidance = CRYPTO_MEMBER_GUIDANCE[member]
    if (memberGuidance !== undefined) return memberGuidance
  }
  return moduleGuidanceOf(module)
}

export const importVerdict = (
  form: 'static import' | 're-export' | 'dynamic import',
  sourceText: string,
  specifier: string,
  member: string | null,
): Verdict | null => {
  const library = libraryGuidanceOf(specifier)
  if (library !== null) {
    return {
      name: `a ${form} of ${sourceText}`,
      actual: `the ${form} source ${sourceText} repeats an Effect module`,
      ...library,
    }
  }
  const module = nodeBuiltinModuleOf(specifier)
  if (module === null) return null
  return {
    name: `a ${form} of ${sourceText}`,
    actual: `the ${form} source ${sourceText} reaches Node directly`,
    ...memberGuidanceOf(module, member),
  }
}

const genericRuntimeVerdict = (written: string, callText: string): Verdict => ({
  name: `\`${written}\``,
  expected: 'no direct Node module loading',
  actual: `\`${callText}\` reaches Node directly`,
  fix:
    "import the Effect service you need at the top of the file; if the Node module is truly required, isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option",
})

export const requireVerdict = (
  written: string,
  callText: string,
  specifier: string | null,
  member: string | null,
): Verdict | null => {
  if (specifier === null) return genericRuntimeVerdict(written, callText)
  const library = libraryGuidanceOf(specifier)
  if (library !== null) {
    return {
      name: `\`${written}\``,
      actual: `\`${callText}\` reaches ${specifier}`,
      ...library,
    }
  }
  const module = nodeBuiltinModuleOf(specifier)
  if (module === null) return null
  return {
    name: `\`${written}\``,
    actual: `\`${callText}\` reaches Node directly`,
    ...memberGuidanceOf(module, member),
  }
}

export const getBuiltinModuleVerdict = (
  written: string,
  callText: string,
  specifier: string | null,
  member: string | null,
): Verdict => {
  if (specifier === null) return genericRuntimeVerdict(written, callText)
  const library = libraryGuidanceOf(specifier)
  if (library !== null) {
    return {
      name: `\`${written}\``,
      actual: `\`${callText}\` reaches ${specifier}`,
      ...library,
    }
  }
  const module = nodeBuiltinModuleOf(specifier) ?? specifier.replace(/^node:/u, '')
  return {
    name: `\`${written}\``,
    actual: `\`${callText}\` reaches Node directly`,
    ...memberGuidanceOf(module, member),
  }
}

export type CryptoGlobalMember = 'subtle' | 'randomUUID' | 'getRandomValues'

export const cryptoGlobalMemberVerdict = (
  written: string,
  member: CryptoGlobalMember,
  nestedMember: string | null,
): Verdict => {
  const guidance = member === 'subtle'
    ? (nestedMember === 'digest' ? DIGEST_GUIDANCE : CRYPTO_SUBTLE_GUIDANCE)
    : member === 'randomUUID'
    ? RANDOM_UUID_GUIDANCE
    : GET_RANDOM_VALUES_GUIDANCE
  return {
    name: `\`${written}\``,
    expected: guidance.expected,
    actual: `\`${written}\` reaches WebCrypto directly`,
    fix: guidance.fix,
  }
}

export const meta = {
  type: 'problem',
  docs: {
    description:
      "Production source that reaches a Node builtin or a library that repeats Effect is refused through every door: a static import, re-export, dynamic import, require, process.getBuiltinModule (directly, through globalThis.process, an alias, or a destructured binding), or a crypto member (subtle, randomUUID, getRandomValues). A local binding that shares a global name is not refused. Every message names the exact Effect replacement, and a platform file is allowed only when its path is listed in the rule's `platformFiles` option. The recommended preset selects the folders outside the rule.",
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULT_OPTIONS_LIST,
  messages: {
    directNode: DIRECT_NODE_MESSAGE,
  },
} as const
