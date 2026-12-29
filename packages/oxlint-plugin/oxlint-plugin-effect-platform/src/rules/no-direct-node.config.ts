import { Effect, Schema as S } from 'effect'

import { BARE_NODE_BUILTIN } from './node-runtime-needs-engines.config.js'

export const Options = S.Struct({
  platformFiles: S.Array(S.String).pipe(
    S.withDecodingDefaultType(Effect.succeed([])),
  ),
})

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
  '`const mac = yield* Mac.Mac` from "effect/crypto/Mac"; `const key = yield* mac.generateKey(Mac.hmacSha256)`; then `yield* mac.sign(key, bytes)` or `yield* mac.verify(key, tag, bytes)`; provide `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file'

const SECURE_RANDOM_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(size)`; encode with `Hex.encode` or `Base64.encode` from "effect/encoding"; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const UUID_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV4()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

const GET_RANDOM_VALUES_FIX =
  '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(view.byteLength)` and copy into `view`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file'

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

export const CRYPTO_MEMBER_GUIDANCE: Readonly<Record<string, Guidance>> = {
  createHash: DIGEST_GUIDANCE,
  createHmac: MAC_GUIDANCE,
  getRandomValues: GET_RANDOM_VALUES_GUIDANCE,
  randomBytes: RANDOM_BYTES_GUIDANCE,
  randomUUID: RANDOM_UUID_GUIDANCE,
}

export const CRYPTO_MODULE_GUIDANCE: Guidance = {
  expected:
    'hashing through the Digest service, HMAC through the Mac service, randomness through the SecureRandom service, and other crypto through the effect/crypto services',
  fix:
    'use `const digest = yield* Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)`, `const mac = yield* Mac.Mac` from "effect/crypto/Mac", `const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", and the other `effect/crypto` services; encode hex and base64 with `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
}

export const CRYPTO_SUBTLE_GUIDANCE: Guidance = {
  expected:
    'hashing through the Digest service, HMAC through the Mac service, randomness through the SecureRandom service, and other crypto through the effect/crypto services',
  fix:
    'use `const digest = yield* Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)`, `const mac = yield* Mac.Mac` from "effect/crypto/Mac", `const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", and the other `effect/crypto` services; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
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
  schema: [S.toJsonSchemaDocument(Options).schema],
  messages: {
    directNode: DIRECT_NODE_MESSAGE,
  },
} as const
