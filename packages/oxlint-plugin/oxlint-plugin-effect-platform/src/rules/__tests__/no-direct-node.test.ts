import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { noDirectNode } from '../no-direct-node.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({
  languageOptions: {
    parserOptions: {
      lang: 'ts',
    },
  },
})

const PROD = 'src/feature.ts'

interface ExpectedGuidance {
  readonly expected: string
  readonly fix: string
}

// Written out here instead of calling the rule's verdict functions, so wrong advice fails the test.
const GUIDANCE = {
  digest: {
    expected: 'hashing through the Digest service',
    fix:
      '`const digest = yield* Digest.Digest` from "effect/crypto/Digest", then `yield* digest.digestHex(Digest.sha256, bytes)`; provide `NodeCrypto.layerDigest` from "@effect/platform-node" once, in the platform file',
  },
  mac: {
    expected: 'HMAC signing and verification through the Mac service',
    fix:
      '`const mac = yield* Mac.Mac` from "effect/crypto/Mac"; `const key = yield* Mac.key(Mac.hmacSha256, secretBytes)` for an existing secret (or `yield* mac.generateKey(Mac.hmacSha256)` for a new key); then `yield* mac.sign(key, bytes)` or `yield* mac.verify(key, tag, bytes)`; provide `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file',
  },
  kdfPbkdf2: {
    expected: 'key derivation through the Kdf service',
    fix:
      '`const kdf = yield* Kdf.Kdf` from "effect/crypto/Kdf", then `yield* kdf.derive(Kdf.pbkdf2Sha256, secret, { salt, length })`; provide `NodeCrypto.layerKdf` from "@effect/platform-node" once, in the platform file',
  },
  signature: {
    expected: 'digital signing and verification through the Signature service',
    fix:
      '`const signature = yield* Signature.Signature` from "effect/crypto/Signature", then `yield* signature.sign(privateKey, data)` or `yield* signature.verify(publicKey, tag, data)` with an algorithm such as `Signature.ed25519`; provide `NodeCrypto.layerSignature` from "@effect/platform-node" once, in the platform file',
  },
  aeadCipher: {
    expected: 'authenticated encryption through the Aead service, or unauthenticated AES-CTR/CBC through Cipher',
    fix:
      '`const aead = yield* Aead.Aead` from "effect/crypto/Aead" with `Aead.aes256Gcm` and `yield* aead.encrypt(key, bytes, { nonce })` / `decrypt`, or `const cipher = yield* Cipher.Cipher` from "effect/crypto/Cipher" with `Cipher.aes256Ctr` or `Cipher.aes256Cbc` and `yield* cipher.encrypt(key, bytes, { iv })` / `decrypt`; provide `NodeCrypto.layerAead` or `NodeCrypto.layerCipher` from "@effect/platform-node" once, in the platform file',
  },
  randomBytes: {
    expected: 'cryptographically secure random bytes through the SecureRandom service',
    fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(size)`; encode with `Hex.encode` or `Base64.encode` from "effect/encoding"; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file',
  },
  getRandomValues: {
    expected: 'cryptographically secure random bytes through the SecureRandom service',
    fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(view.byteLength)` and copy into `view`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file',
  },
  randomUuid: {
    expected: 'a UUID through the SecureRandom service',
    fix:
      '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV4()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file',
  },
  crypto: {
    expected:
      'crypto through the Effect crypto services: Digest, Mac, Signature, KeyAgreement, Kdf, Aead, Cipher, and SecureRandom',
    fix:
      'use `Digest.Digest` from "effect/crypto/Digest", `Mac.Mac` from "effect/crypto/Mac", `Signature.Signature` from "effect/crypto/Signature", `KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", `Kdf.Kdf` from "effect/crypto/Kdf", `Aead.Aead` from "effect/crypto/Aead", `Cipher.Cipher` from "effect/crypto/Cipher", and `SecureRandom.SecureRandom` from "effect/crypto/SecureRandom"; encode hex and base64 with `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
  },
  subtle: {
    expected:
      'crypto through the Effect crypto services: Digest, Mac, Signature, KeyAgreement, Kdf, Aead, Cipher, and SecureRandom',
    fix:
      'use `Digest.Digest` from "effect/crypto/Digest", `Mac.Mac` from "effect/crypto/Mac", `Signature.Signature` from "effect/crypto/Signature", `KeyAgreement.KeyAgreement` from "effect/crypto/KeyAgreement", `Kdf.Kdf` from "effect/crypto/Kdf", `Aead.Aead` from "effect/crypto/Aead", `Cipher.Cipher` from "effect/crypto/Cipher", and `SecureRandom.SecureRandom` from "effect/crypto/SecureRandom"; encode hex and base64 with `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
  },
  fileSystem: {
    expected: 'file system access through the FileSystem service',
    fix:
      '`const fs = yield* FileSystem.FileSystem` from "effect/FileSystem"; provide `NodeFileSystem.layer` from "@effect/platform-node" once, in the platform file',
  },
  path: {
    expected: 'path operations through the Path service',
    fix:
      '`const path = yield* Path.Path` from "effect/Path"; provide `NodePath.layer` from "@effect/platform-node" once, in the platform file',
  },
  childProcess: {
    expected: 'child processes through the ChildProcessSpawner service and ChildProcess',
    fix:
      '`import { ChildProcess, ChildProcessSpawner } from "effect/process"`, then `const spawner = yield* ChildProcessSpawner.ChildProcessSpawner` and `ChildProcess.make(...)`; provide `NodeChildProcessSpawner.layer` from "@effect/platform-node" once, in the platform file',
  },
  url: {
    expected: 'URLs through the Web URL and URLSearchParams globals, and file URLs through the Path service',
    fix:
      'use global `URL` and `URLSearchParams`, or `const path = yield* Path.Path` from "effect/Path" and `yield* path.fromFileUrl(url)` or `yield* path.toFileUrl(path)`',
  },
  timers: {
    expected: 'time and scheduling through the Clock service and Effect.sleep',
    fix:
      'use `Effect.sleep(Duration.millis(ms))` and `Effect.repeat(effect, Schedule.spaced(Duration.millis(ms)))` from "effect", with `Duration` from "effect/Duration" and `Schedule` from "effect/Schedule"; read time through `Clock.currentTimeMillis` from "effect/Clock"',
  },
  os: {
    expected: 'no direct node:os access; Effect 4 has no replacement for node:os',
    fix:
      'read environment values through `Config.String` from "effect/Config"; for anything else isolate `node:os` in a platform file and add that file\'s repo-relative path to this rule\'s `platformFiles` option',
  },
  module: {
    expected: 'no direct node:module access; Effect 4 has no replacement for node:module',
    fix:
      "use ES module imports and `import.meta`; if `node:module` is truly required, isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option",
  },
  genericLoading: {
    expected: 'no direct Node module loading',
    fix:
      "import the Effect service you need at the top of the file; if the Node module is truly required, isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option",
  },
  cryptoJs: {
    expected: 'hashing through the Digest service, HMAC through the Mac service, and encryption through effect/crypto',
    fix:
      'use `Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)`, `Mac.Mac` from "effect/crypto/Mac", `Aead` and `Cipher` from "effect/crypto", and `Hex` and `Base64` from "effect/encoding"; provide the matching `NodeCrypto.layer*` from "@effect/platform-node" once, in the platform file',
  },
  hashJs: {
    expected: 'hashing through the Digest service and HMAC through the Mac service',
    fix:
      'use `const digest = yield* Digest.Digest` from "effect/crypto/Digest" with `yield* digest.digestHex(Digest.sha256, bytes)` and `const mac = yield* Mac.Mac` from "effect/crypto/Mac"; provide `NodeCrypto.layerDigest` and `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file',
  },
  encoding: {
    expected: 'encoding through effect/encoding',
    fix: 'use `Hex.encode`/`Hex.decode` or `Base64.encode`/`Base64.decode` from "effect/encoding"',
  },
  streams: {
    expected: 'streams through the Stream module',
    fix: 'use `import * as Stream from "effect/Stream"`',
  },
} as const satisfies Readonly<Record<string, ExpectedGuidance>>

const refusal = (name: string, actual: string, guidance: ExpectedGuidance) => ({
  messageId: 'directNode' as const,
  data: { name, expected: guidance.expected, actual, fix: guidance.fix },
})

const importRefusal = (
  form: 'static import' | 're-export' | 'dynamic import',
  sourceText: string,
  guidance: ExpectedGuidance,
  kind: 'node' | 'library',
) =>
  refusal(
    `a ${form} of ${sourceText}`,
    `the ${form} source ${sourceText} ${kind === 'node' ? 'reaches Node directly' : 'repeats an Effect module'}`,
    guidance,
  )

const callRefusal = (written: string, callText: string, guidance: ExpectedGuidance) =>
  refusal(`\`${written}\``, `\`${callText}\` reaches Node directly`, guidance)

const cryptoRefusal = (written: string, guidance: ExpectedGuidance) =>
  refusal(`\`${written}\``, `\`${written}\` reaches WebCrypto directly`, guidance)

const GET_BUILTIN_CRYPTO_CASES = [
  [
    'Should_Report_When_ProcessGetBuiltinModuleLoadsCrypto',
    "process.getBuiltinModule('node:crypto')",
    "process.getBuiltinModule('node:crypto')",
  ],
  [
    'Should_Report_When_AnAliasReadsGetBuiltinModule',
    "const p = process\np.getBuiltinModule('node:crypto')",
    "p.getBuiltinModule('node:crypto')",
  ],
  [
    'Should_Report_When_AGlobalThisProcessAliasReadsGetBuiltinModule',
    "const p = globalThis.process\np.getBuiltinModule('node:crypto')",
    "p.getBuiltinModule('node:crypto')",
  ],
  [
    'Should_Report_When_GetBuiltinModuleIsDestructuredFromProcess',
    "const { getBuiltinModule } = process\ngetBuiltinModule('node:crypto')",
    "getBuiltinModule('node:crypto')",
  ],
  [
    'Should_Report_When_GetBuiltinModuleIsDestructuredAndRenamed',
    "const { getBuiltinModule: gim } = globalThis.process\ngim('node:crypto')",
    "gim('node:crypto')",
  ],
  [
    'Should_Report_When_ProcessIsDestructuredFromGlobalThis',
    "const { process: p } = globalThis\np.getBuiltinModule('node:crypto')",
    "p.getBuiltinModule('node:crypto')",
  ],
  [
    'Should_Report_When_GetBuiltinModuleIsReadThroughComputedKeys',
    "globalThis['process']['getBuiltinModule']('node:crypto')",
    "globalThis['process']['getBuiltinModule']('node:crypto')",
  ],
] as const

const IMPORT_CASES = [
  [
    'Should_Report_When_StaticImportNamesCreateHash',
    "import { createHash } from 'node:crypto'",
    'static import',
    "'node:crypto'",
    GUIDANCE.digest,
    'node',
  ],
  [
    'Should_Report_When_StaticImportNamesCreateHmac',
    "import { createHmac } from 'node:crypto'",
    'static import',
    "'node:crypto'",
    GUIDANCE.mac,
    'node',
  ],
  [
    'Should_Report_When_StaticImportNamesPbkdf2Sync',
    "import { pbkdf2Sync } from 'node:crypto'",
    'static import',
    "'node:crypto'",
    GUIDANCE.kdfPbkdf2,
    'node',
  ],
  [
    'Should_Report_When_StaticImportNamesSign',
    "import { sign } from 'node:crypto'",
    'static import',
    "'node:crypto'",
    GUIDANCE.signature,
    'node',
  ],
  [
    'Should_Report_When_StaticImportNamesCreateCipheriv',
    "import { createCipheriv } from 'node:crypto'",
    'static import',
    "'node:crypto'",
    GUIDANCE.aeadCipher,
    'node',
  ],
  [
    'Should_Report_When_StaticSideEffectImportLoadsFs',
    "import 'node:fs'",
    'static import',
    "'node:fs'",
    GUIDANCE.fileSystem,
    'node',
  ],
  [
    'Should_Report_When_BareNodeImportLoadsFs',
    "import fs from 'fs'",
    'static import',
    "'fs'",
    GUIDANCE.fileSystem,
    'node',
  ],
  [
    'Should_Report_When_NamedReexportNamesCreateHmac',
    "export { createHmac } from 'node:crypto'",
    're-export',
    "'node:crypto'",
    GUIDANCE.mac,
    'node',
  ],
  [
    'Should_Report_When_ExportAllReexportsFs',
    "export * from 'node:fs'",
    're-export',
    "'node:fs'",
    GUIDANCE.fileSystem,
    'node',
  ],
  [
    'Should_Report_When_DynamicImportLoadsCrypto',
    "const load = async () => import('node:crypto')",
    'dynamic import',
    "'node:crypto'",
    GUIDANCE.crypto,
    'node',
  ],
  [
    'Should_Report_When_PathIsImported',
    "import path from 'node:path'",
    'static import',
    "'node:path'",
    GUIDANCE.path,
    'node',
  ],
  [
    'Should_Report_When_ChildProcessIsImported',
    "import { spawn } from 'node:child_process'",
    'static import',
    "'node:child_process'",
    GUIDANCE.childProcess,
    'node',
  ],
  [
    'Should_Report_When_UrlIsImported',
    "import { fileURLToPath } from 'node:url'",
    'static import',
    "'node:url'",
    GUIDANCE.url,
    'node',
  ],
  [
    'Should_Report_When_TimersIsImported',
    "import { setTimeout } from 'node:timers'",
    'static import',
    "'node:timers'",
    GUIDANCE.timers,
    'node',
  ],
  [
    'Should_Report_When_OsIsImported',
    "import os from 'node:os'",
    'static import',
    "'node:os'",
    GUIDANCE.os,
    'node',
  ],
  [
    'Should_Report_When_ModuleIsImported',
    "import { createRequire } from 'node:module'",
    'static import',
    "'node:module'",
    GUIDANCE.module,
    'node',
  ],
  [
    'Should_Report_When_NobleHashesIsImported',
    "import { sha256 } from '@noble/hashes/sha256'",
    'static import',
    "'@noble/hashes/sha256'",
    GUIDANCE.digest,
    'library',
  ],
  [
    'Should_Report_When_CryptoJsIsImported',
    "import CryptoJS from 'crypto-js'",
    'static import',
    "'crypto-js'",
    GUIDANCE.cryptoJs,
    'library',
  ],
  [
    'Should_Report_When_JsSha256IsImported',
    "import { sha256 } from 'js-sha256'",
    'static import',
    "'js-sha256'",
    GUIDANCE.digest,
    'library',
  ],
  [
    'Should_Report_When_HashJsIsImported',
    "import hash from 'hash.js'",
    'static import',
    "'hash.js'",
    GUIDANCE.hashJs,
    'library',
  ],
  [
    'Should_Report_When_StdEncodingIsImported',
    "import * as encoding from '@std/encoding'",
    'static import',
    "'@std/encoding'",
    GUIDANCE.encoding,
    'library',
  ],
  [
    'Should_Report_When_StdFsIsImported',
    "import * as fs from '@std/fs'",
    'static import',
    "'@std/fs'",
    GUIDANCE.fileSystem,
    'library',
  ],
  [
    'Should_Report_When_StdPathIsImported',
    "import path from '@std/path'",
    'static import',
    "'@std/path'",
    GUIDANCE.path,
    'library',
  ],
  [
    'Should_Report_When_StdStreamsIsImported',
    "import * as streams from '@std/streams'",
    'static import',
    "'@std/streams'",
    GUIDANCE.streams,
    'library',
  ],
] as const

const REQUIRE_CASES = [
  [
    'Should_Report_When_RequireLoadsCrypto',
    "require('node:crypto')",
    "require('node:crypto')",
    "require('node:crypto')",
    GUIDANCE.crypto,
  ],
  [
    'Should_Report_When_RequireReturnsCreateHmac',
    "require('node:crypto').createHmac('sha256', 'k')",
    "require('node:crypto').createHmac",
    "require('node:crypto')",
    GUIDANCE.mac,
  ],
] as const

const GET_BUILTIN_MEMBER_CASES = [
  [
    'Should_Report_When_GetBuiltinModuleReturnsRandomBytes',
    "process.getBuiltinModule('node:crypto').randomBytes(16)",
    "process.getBuiltinModule('node:crypto').randomBytes",
    "process.getBuiltinModule('node:crypto')",
    GUIDANCE.randomBytes,
  ],
  [
    'Should_Report_When_GetBuiltinModuleReturnsRandomUUID',
    "process.getBuiltinModule('node:crypto').randomUUID()",
    "process.getBuiltinModule('node:crypto').randomUUID",
    "process.getBuiltinModule('node:crypto')",
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_GetBuiltinModuleLoadsAnUnknownCapabilityDynamically',
    "const name = 'node:crypto'\nprocess.getBuiltinModule(name)",
    'process.getBuiltinModule(name)',
    'process.getBuiltinModule(name)',
    GUIDANCE.genericLoading,
  ],
  [
    'Should_Report_When_GetBuiltinModuleResultIsWrappedBeforeMemberAccess',
    "(process.getBuiltinModule('node:crypto') as any).randomUUID()",
    "(process.getBuiltinModule('node:crypto') as any).randomUUID",
    "process.getBuiltinModule('node:crypto')",
    GUIDANCE.randomUuid,
  ],
] as const

const CRYPTO_GLOBAL_CASES = [
  ['Should_Report_When_CryptoSubtleIsRead', 'crypto.subtle', 'crypto.subtle', GUIDANCE.subtle],
  [
    'Should_Report_Once_When_CryptoSubtleDigestIsCalled',
    "crypto.subtle.digest('SHA-256', bytes)",
    'crypto.subtle.digest',
    GUIDANCE.digest,
  ],
  [
    'Should_Report_When_CryptoSubtleIsReadThroughGlobalThis',
    'globalThis.crypto.subtle',
    'globalThis.crypto.subtle',
    GUIDANCE.subtle,
  ],
  [
    'Should_Report_Once_When_CryptoSubtleIsDestructured',
    "const { subtle } = crypto\nsubtle.digest('SHA-256', bytes)",
    'subtle.digest',
    GUIDANCE.digest,
  ],
  ['Should_Report_When_CryptoRandomUUIDIsCalled', 'crypto.randomUUID()', 'crypto.randomUUID', GUIDANCE.randomUuid],
  [
    'Should_Report_When_CryptoRandomUUIDIsCalledThroughGlobalThis',
    'globalThis.crypto.randomUUID()',
    'globalThis.crypto.randomUUID',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_CryptoRandomUUIDIsCalledThroughAnAlias',
    'const c = crypto\nc.randomUUID()',
    'c.randomUUID',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_CryptoRandomUUIDIsDestructured',
    'const { randomUUID } = crypto\nrandomUUID()',
    'randomUUID',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_CryptoRandomUUIDIsDestructuredAndRenamed',
    'const { randomUUID: uuid } = crypto\nuuid()',
    'uuid',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_CryptoGetRandomValuesIsCalled',
    'crypto.getRandomValues(bytes)',
    'crypto.getRandomValues',
    GUIDANCE.getRandomValues,
  ],
  [
    'Should_Report_When_CryptoGetRandomValuesIsCalledThroughGlobalThis',
    'globalThis.crypto.getRandomValues(bytes)',
    'globalThis.crypto.getRandomValues',
    GUIDANCE.getRandomValues,
  ],
  [
    'Should_Report_When_CryptoGetRandomValuesIsCalledThroughAnAlias',
    'const c = crypto\nc.getRandomValues(bytes)',
    'c.getRandomValues',
    GUIDANCE.getRandomValues,
  ],
  [
    'Should_Report_When_CryptoGetRandomValuesIsDestructured',
    'const { getRandomValues } = crypto\ngetRandomValues(bytes)',
    'getRandomValues',
    GUIDANCE.getRandomValues,
  ],
  [
    'Should_Report_When_CryptoGetRandomValuesIsDestructuredAndRenamed',
    'const { getRandomValues: fill } = crypto\nfill(bytes)',
    'fill',
    GUIDANCE.getRandomValues,
  ],
  [
    'Should_Report_When_CryptoSubtleIsReadThroughWindow',
    "window.crypto.subtle.digest('SHA-256', bytes)",
    'window.crypto.subtle.digest',
    GUIDANCE.digest,
  ],
  [
    'Should_Report_When_CryptoRandomUUIDIsCalledThroughSelf',
    'self.crypto.randomUUID()',
    'self.crypto.randomUUID',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_When_CryptoAliasComesFromOptionalChain',
    'const c = globalThis?.crypto\nc.subtle',
    'c.subtle',
    GUIDANCE.subtle,
  ],
  [
    'Should_Report_When_CryptoMemberIsReadThroughAsExpression',
    '(crypto as Crypto).randomUUID()',
    '(crypto as Crypto).randomUUID',
    GUIDANCE.randomUuid,
  ],
  [
    'Should_Report_Once_When_CryptoSubtleIsWrappedBeforeDigest',
    "(crypto.subtle as SubtleCrypto).digest('SHA-256', bytes)",
    '(crypto.subtle as SubtleCrypto).digest',
    GUIDANCE.digest,
  ],
  [
    'Should_Report_Once_When_DestructuredSubtleIsWrappedBeforeDigest',
    "const { subtle } = crypto;\n(subtle as SubtleCrypto).digest('SHA-256', bytes)",
    '(subtle as SubtleCrypto).digest',
    GUIDANCE.digest,
  ],
] as const

ruleTester.run('no-direct-node', noDirectNode, {
  valid: [
    {
      name: 'Should_Pass_When_AnEffectModuleIsImported',
      code: "import { Digest } from 'effect/crypto/Digest'\nexport const algorithm = Digest.sha256",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AThirdPartyNameOnlyStartsLikeABuiltin',
      code: "import fs from 'fs-extra'",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AProcessLocalSharesTheName',
      code: "const process = { getBuiltinModule: () => ({}) }\nprocess.getBuiltinModule('node:crypto')",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AProcessParameterCrossesTheBoundary',
      code:
        "const read = (process: { getBuiltinModule: (name: string) => unknown }) => process.getBuiltinModule('node:crypto')",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AGlobalThisLocalSharesTheName',
      code:
        "const globalThis = { process: { getBuiltinModule: () => ({}) } }\nglobalThis.process.getBuiltinModule('node:crypto')",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_ARequireLocalSharesTheName',
      code: "const require = (name: string) => name\nrequire('node:crypto')",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AGetBuiltinModuleBindingComesFromALocalObject',
      code: "const { getBuiltinModule } = { getBuiltinModule: () => ({}) }\ngetBuiltinModule('node:crypto')",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_ACryptoLocalSharesTheName',
      code:
        "const crypto = { subtle: {}, randomUUID: () => '', getRandomValues: (bytes: Uint8Array) => bytes }\ncrypto.subtle\ncrypto.randomUUID()\ncrypto.getRandomValues(new Uint8Array())",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_AWindowLocalSharesTheName',
      code:
        "const window = { crypto: { subtle: {}, randomUUID: () => '', getRandomValues: (bytes: Uint8Array) => bytes } }\nwindow.crypto.subtle\nwindow.crypto.randomUUID()\nwindow.crypto.getRandomValues(new Uint8Array())",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_ASelfLocalSharesTheName',
      code:
        "const self = { crypto: { subtle: {}, randomUUID: () => '', getRandomValues: (bytes: Uint8Array) => bytes } }\nself.crypto.subtle\nself.crypto.randomUUID()\nself.crypto.getRandomValues(new Uint8Array())",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_ACryptoDestructuringComesFromALocalObject',
      code:
        "const { subtle, randomUUID, getRandomValues } = { subtle: {}, randomUUID: () => '', getRandomValues: (bytes: Uint8Array) => bytes }\nsubtle\nrandomUUID()\ngetRandomValues(new Uint8Array())",
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_TheFileIsAListedPlatformFile',
      code: "import { createHash } from 'node:crypto'",
      filename: '/repo/packages/app/src/platform.ts',
      options: [{ platformFiles: ['packages/app/src/platform.ts'] }],
    },
    {
      name: 'Should_Pass_When_ARequireLoadsALocalModule',
      code: "const local = require('./local.js')",
      filename: PROD,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_Once_When_GetBuiltinModuleCreateHashHashes',
      code: "globalThis.process.getBuiltinModule('node:crypto').createHash('sha256').update(content).digest('hex')",
      filename: PROD,
      errors: [
        callRefusal(
          "globalThis.process.getBuiltinModule('node:crypto').createHash",
          "globalThis.process.getBuiltinModule('node:crypto')",
          GUIDANCE.digest,
        ),
      ],
    },
    ...GET_BUILTIN_CRYPTO_CASES.map(([name, code, callText]) => ({
      name,
      code,
      filename: PROD,
      errors: [callRefusal(callText, callText, GUIDANCE.crypto)],
    })),
    ...IMPORT_CASES.map(([name, code, form, sourceText, guidance, kind]) => ({
      name,
      code,
      filename: PROD,
      errors: [importRefusal(form, sourceText, guidance, kind)],
    })),
    ...REQUIRE_CASES.map(([name, code, written, callText, guidance]) => ({
      name,
      code,
      filename: PROD,
      errors: [callRefusal(written, callText, guidance)],
    })),
    ...GET_BUILTIN_MEMBER_CASES.map(([name, code, written, callText, guidance]) => ({
      name,
      code,
      filename: PROD,
      errors: [callRefusal(written, callText, guidance)],
    })),
    ...CRYPTO_GLOBAL_CASES.map(([name, code, written, guidance]) => ({
      name,
      code,
      filename: PROD,
      errors: [cryptoRefusal(written, guidance)],
    })),
    {
      name: 'Should_Report_When_ProcessGetBuiltinModuleIsReadThroughAsExpression',
      code: "(globalThis as any).process.getBuiltinModule('fs')",
      filename: PROD,
      errors: [
        callRefusal(
          "(globalThis as any).process.getBuiltinModule('fs')",
          "(globalThis as any).process.getBuiltinModule('fs')",
          GUIDANCE.fileSystem,
        ),
      ],
    },
    {
      name: 'Should_Report_When_ProcessGetBuiltinModuleIsReadThroughSatisfiesExpression',
      code: "(globalThis satisfies unknown).process.getBuiltinModule('fs')",
      filename: PROD,
      errors: [
        callRefusal(
          "(globalThis satisfies unknown).process.getBuiltinModule('fs')",
          "(globalThis satisfies unknown).process.getBuiltinModule('fs')",
          GUIDANCE.fileSystem,
        ),
      ],
    },
    {
      name: 'Should_Report_When_ProcessGetBuiltinModuleIsReadThroughTypeAssertion',
      code: "(<any>globalThis).process.getBuiltinModule('fs')",
      filename: PROD,
      errors: [
        callRefusal(
          "(<any>globalThis).process.getBuiltinModule('fs')",
          "(<any>globalThis).process.getBuiltinModule('fs')",
          GUIDANCE.fileSystem,
        ),
      ],
    },
    {
      name: 'Should_Report_When_ProcessGetBuiltinModuleIsReadThroughNonNullExpression',
      code: "process!.getBuiltinModule('fs')",
      filename: PROD,
      errors: [
        callRefusal(
          "process!.getBuiltinModule('fs')",
          "process!.getBuiltinModule('fs')",
          GUIDANCE.fileSystem,
        ),
      ],
    },
    {
      name: 'Should_Report_OnceAtTheUse_When_CryptoSubtleIsAliased',
      code: "const s = crypto.subtle\nawait s.digest('SHA-256', bytes)",
      filename: PROD,
      errors: [cryptoRefusal('s.digest', GUIDANCE.digest)],
    },
    {
      name: 'Should_Report_When_CryptoSubtleAliasIsNeverUsed',
      code: 'const s = crypto.subtle',
      filename: PROD,
      errors: [cryptoRefusal('crypto.subtle', GUIDANCE.subtle)],
    },
    {
      name: 'Should_Report_OnceAtTheUse_When_CryptoRandomUUIDIsAliased',
      code: 'const make = crypto.randomUUID\nmake()',
      filename: PROD,
      errors: [cryptoRefusal('make', GUIDANCE.randomUuid)],
    },
    {
      name: 'Should_Report_When_CryptoRandomUUIDAliasIsNeverUsed',
      code: 'const make = crypto.randomUUID',
      filename: PROD,
      errors: [cryptoRefusal('crypto.randomUUID', GUIDANCE.randomUuid)],
    },
    {
      name: 'Should_Report_OncePerUse_When_CryptoSubtleAliasIsUsedTwice',
      code: "const s = crypto.subtle\ns.digest('SHA-256', bytes)\ns.digest('SHA-256', bytes)",
      filename: PROD,
      errors: [
        cryptoRefusal('s.digest', GUIDANCE.digest),
        cryptoRefusal('s.digest', GUIDANCE.digest),
      ],
    },
    {
      name: 'Should_Report_When_CryptoSubtleIsDestructuredAndNeverUsed',
      code: 'const { subtle } = crypto',
      filename: PROD,
      errors: [cryptoRefusal('subtle', GUIDANCE.subtle)],
    },
    {
      name: 'Should_Report_When_CryptoRandomUUIDIsDestructuredAndNeverUsed',
      code: 'const { randomUUID } = crypto',
      filename: PROD,
      errors: [cryptoRefusal('randomUUID', GUIDANCE.randomUuid)],
    },
    {
      name: 'Should_Report_OncePerUse_When_CryptoRandomUUIDIsDestructuredAndUsedTwice',
      code: 'const { randomUUID } = crypto\nrandomUUID()\nrandomUUID()',
      filename: PROD,
      errors: [
        cryptoRefusal('randomUUID', GUIDANCE.randomUuid),
        cryptoRefusal('randomUUID', GUIDANCE.randomUuid),
      ],
    },
    {
      name: 'Should_Report_When_TheNodeImportIsInATestFile',
      code: "import { createHash } from 'node:crypto'",
      filename: 'src/feature.test.ts',
      errors: [importRefusal('static import', "'node:crypto'", GUIDANCE.digest, 'node')],
    },
    {
      name: 'Should_Report_When_TheFileIsNotAListedPlatformFile',
      code: "import { createHash } from 'node:crypto'",
      filename: 'packages/app/src/platform.ts',
      options: [{ platformFiles: ['packages/other/src/platform.ts'] }],
      errors: [importRefusal('static import', "'node:crypto'", GUIDANCE.digest, 'node')],
    },
    {
      name: 'Should_Report_When_TheRuleIsRunOnAFixturePathWithoutThePreset',
      code: "import { createHash } from 'node:crypto'",
      filename: 'src/__fixtures__/feature.ts',
      errors: [importRefusal('static import', "'node:crypto'", GUIDANCE.digest, 'node')],
    },
  ],
})
