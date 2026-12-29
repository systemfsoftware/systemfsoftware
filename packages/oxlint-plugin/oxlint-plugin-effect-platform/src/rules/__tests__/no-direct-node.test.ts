import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import {
  cryptoSubtleVerdict,
  getBuiltinModuleVerdict,
  importVerdict,
  requireVerdict,
} from '../no-direct-node.config.js'
import type { Verdict } from '../no-direct-node.config.js'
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

const errorFor = (verdict: Verdict) => ({
  messageId: 'directNode' as const,
  data: {
    name: verdict.name,
    expected: verdict.expected,
    actual: verdict.actual,
    fix: verdict.fix,
  },
})

const importError = (
  form: 'static import' | 're-export' | 'dynamic import',
  sourceText: string,
  specifier: string,
  member: string | null = null,
) => {
  const verdict = importVerdict(form, sourceText, specifier, member)
  if (verdict === null) throw new Error(`expected an import verdict for ${specifier}`)
  return errorFor(verdict)
}

const runtimeError = (kind: 'require' | 'getBuiltinModule', code: string, specifier: string | null = null) => {
  const callText = code.includes('\n') ? code.slice(code.lastIndexOf('\n') + 1) : code
  const verdict = kind === 'require'
    ? requireVerdict(callText, callText, specifier, null)
    : getBuiltinModuleVerdict(callText, callText, specifier, null)
  if (verdict === null) throw new Error(`expected a ${kind} verdict`)
  return errorFor(verdict)
}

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
      code: 'const crypto = { subtle: {} }\ncrypto.subtle',
      filename: PROD,
    },
    {
      name: 'Should_Pass_When_TheNodeImportIsInAFixtureDirectory',
      code: "import { createHash } from 'node:crypto'",
      filename: 'src/__fixtures__/feature.ts',
    },
    {
      name: 'Should_Pass_When_TheNodeImportIsInATestResource',
      code: "import { createHash } from 'node:crypto'",
      filename: 'src/testResources/feature.ts',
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
      errors: [{
        messageId: 'directNode',
        data: {
          name: "`globalThis.process.getBuiltinModule('node:crypto').createHash`",
          expected: 'hashing through the Digest service',
          actual: "`globalThis.process.getBuiltinModule('node:crypto')` reaches Node directly",
          fix:
            '`const digest = yield* Digest.Digest` from "effect/crypto/Digest", then `yield* digest.digestHex(Digest.sha256, bytes)`; provide `NodeCrypto.layerDigest` from "@effect/platform-node" once, in the platform file',
        },
      }],
    },
    {
      name: 'Should_Report_When_ProcessGetBuiltinModuleLoadsCrypto',
      code: "process.getBuiltinModule('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "process.getBuiltinModule('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_AnAliasReadsGetBuiltinModule',
      code: "const p = process\np.getBuiltinModule('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "p.getBuiltinModule('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_AGlobalThisProcessAliasReadsGetBuiltinModule',
      code: "const p = globalThis.process\np.getBuiltinModule('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "p.getBuiltinModule('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleIsDestructuredFromProcess',
      code: "const { getBuiltinModule } = process\ngetBuiltinModule('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "getBuiltinModule('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleIsDestructuredAndRenamed',
      code: "const { getBuiltinModule: gim } = globalThis.process\ngim('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "gim('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_ProcessIsDestructuredFromGlobalThis',
      code: "const { process: p } = globalThis\np.getBuiltinModule('node:crypto')",
      filename: PROD,
      errors: [runtimeError('getBuiltinModule', "p.getBuiltinModule('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleIsReadThroughComputedKeys',
      code: "globalThis['process']['getBuiltinModule']('node:crypto')",
      filename: PROD,
      errors: [
        runtimeError('getBuiltinModule', "globalThis['process']['getBuiltinModule']('node:crypto')", 'node:crypto'),
      ],
    },
    {
      name: 'Should_Report_When_StaticImportNamesCreateHash',
      code: "import { createHash } from 'node:crypto'",
      filename: PROD,
      errors: [importError('static import', "'node:crypto'", 'node:crypto', 'createHash')],
    },
    {
      name: 'Should_Report_When_StaticSideEffectImportLoadsFs',
      code: "import 'node:fs'",
      filename: PROD,
      errors: [importError('static import', "'node:fs'", 'node:fs')],
    },
    {
      name: 'Should_Report_When_BareNodeImportLoadsFs',
      code: "import fs from 'fs'",
      filename: PROD,
      errors: [importError('static import', "'fs'", 'fs')],
    },
    {
      name: 'Should_Report_When_NamedReexportNamesCreateHmac',
      code: "export { createHmac } from 'node:crypto'",
      filename: PROD,
      errors: [importError('re-export', "'node:crypto'", 'node:crypto', 'createHmac')],
    },
    {
      name: 'Should_Report_When_ExportAllReexportsFs',
      code: "export * from 'node:fs'",
      filename: PROD,
      errors: [importError('re-export', "'node:fs'", 'node:fs')],
    },
    {
      name: 'Should_Report_When_DynamicImportLoadsCrypto',
      code: "const load = async () => import('node:crypto')",
      filename: PROD,
      errors: [importError('dynamic import', "'node:crypto'", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_RequireLoadsCrypto',
      code: "require('node:crypto')",
      filename: PROD,
      errors: [runtimeError('require', "require('node:crypto')", 'node:crypto')],
    },
    {
      name: 'Should_Report_When_RequireReturnsCreateHmac',
      code: "require('node:crypto').createHmac('sha256', 'k')",
      filename: PROD,
      errors: [{
        messageId: 'directNode',
        data: {
          name: "`require('node:crypto').createHmac`",
          expected: 'HMAC signing and verification through the Mac service',
          actual: "`require('node:crypto')` reaches Node directly",
          fix:
            '`const mac = yield* Mac.Mac` from "effect/crypto/Mac"; `const key = yield* mac.generateKey(Mac.hmacSha256)`; then `yield* mac.sign(key, bytes)` or `yield* mac.verify(key, tag, bytes)`; provide `NodeCrypto.layerMac` from "@effect/platform-node" once, in the platform file',
        },
      }],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleReturnsRandomBytes',
      code: "process.getBuiltinModule('node:crypto').randomBytes(16)",
      filename: PROD,
      errors: [{
        messageId: 'directNode',
        data: {
          name: "`process.getBuiltinModule('node:crypto').randomBytes`",
          expected: 'cryptographically secure random bytes through the SecureRandom service',
          actual: "`process.getBuiltinModule('node:crypto')` reaches Node directly",
          fix:
            '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.randomBytes(size)`; encode with `Hex.encode` or `Base64.encode` from "effect/encoding"; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file',
        },
      }],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleReturnsRandomUUID',
      code: "process.getBuiltinModule('node:crypto').randomUUID()",
      filename: PROD,
      errors: [{
        messageId: 'directNode',
        data: {
          name: "`process.getBuiltinModule('node:crypto').randomUUID`",
          expected: 'a UUID through the SecureRandom service',
          actual: "`process.getBuiltinModule('node:crypto')` reaches Node directly",
          fix:
            '`const random = yield* SecureRandom.SecureRandom` from "effect/crypto/SecureRandom", then `yield* random.uuidV4()`; provide `NodeCrypto.layerSecureRandom` from "@effect/platform-node" once, in the platform file',
        },
      }],
    },
    {
      name: 'Should_Report_When_GetBuiltinModuleLoadsAnUnknownCapabilityDynamically',
      code: "const name = 'node:crypto'\nprocess.getBuiltinModule(name)",
      filename: PROD,
      errors: [{
        messageId: 'directNode',
        data: {
          name: '`process.getBuiltinModule(name)`',
          expected: 'no direct Node module loading',
          actual: '`process.getBuiltinModule(name)` reaches Node directly',
          fix:
            "import the Effect service you need at the top of the file; if the Node module is truly required, isolate it in a platform file and add that file's repo-relative path to this rule's `platformFiles` option",
        },
      }],
    },
    {
      name: 'Should_Report_When_CryptoSubtleIsRead',
      code: 'crypto.subtle',
      filename: PROD,
      errors: [errorFor(cryptoSubtleVerdict('crypto.subtle', null))],
    },
    {
      name: 'Should_Report_Once_When_CryptoSubtleDigestIsCalled',
      code: "crypto.subtle.digest('SHA-256', bytes)",
      filename: PROD,
      errors: [errorFor(cryptoSubtleVerdict('crypto.subtle.digest', 'digest'))],
    },
    {
      name: 'Should_Report_When_CryptoSubtleIsReadThroughGlobalThis',
      code: 'globalThis.crypto.subtle',
      filename: PROD,
      errors: [errorFor(cryptoSubtleVerdict('globalThis.crypto.subtle', null))],
    },
    {
      name: 'Should_Report_When_NobleHashesIsImported',
      code: "import { sha256 } from '@noble/hashes/sha256'",
      filename: PROD,
      errors: [importError('static import', "'@noble/hashes/sha256'", '@noble/hashes/sha256')],
    },
    {
      name: 'Should_Report_When_CryptoJsIsImported',
      code: "import CryptoJS from 'crypto-js'",
      filename: PROD,
      errors: [importError('static import', "'crypto-js'", 'crypto-js')],
    },
    {
      name: 'Should_Report_When_JsSha256IsImported',
      code: "import { sha256 } from 'js-sha256'",
      filename: PROD,
      errors: [importError('static import', "'js-sha256'", 'js-sha256')],
    },
    {
      name: 'Should_Report_When_HashJsIsImported',
      code: "import hash from 'hash.js'",
      filename: PROD,
      errors: [importError('static import', "'hash.js'", 'hash.js')],
    },
    {
      name: 'Should_Report_When_StdEncodingIsImported',
      code: "import * as encoding from '@std/encoding'",
      filename: PROD,
      errors: [importError('static import', "'@std/encoding'", '@std/encoding')],
    },
    {
      name: 'Should_Report_When_StdFsIsImported',
      code: "import * as fs from '@std/fs'",
      filename: PROD,
      errors: [importError('static import', "'@std/fs'", '@std/fs')],
    },
    {
      name: 'Should_Report_When_PathIsImported',
      code: "import path from 'node:path'",
      filename: PROD,
      errors: [importError('static import', "'node:path'", 'node:path')],
    },
    {
      name: 'Should_Report_When_ChildProcessIsImported',
      code: "import { spawn } from 'node:child_process'",
      filename: PROD,
      errors: [importError('static import', "'node:child_process'", 'node:child_process')],
    },
    {
      name: 'Should_Report_When_UrlIsImported',
      code: "import { fileURLToPath } from 'node:url'",
      filename: PROD,
      errors: [importError('static import', "'node:url'", 'node:url')],
    },
    {
      name: 'Should_Report_When_TimersIsImported',
      code: "import { setTimeout } from 'node:timers'",
      filename: PROD,
      errors: [importError('static import', "'node:timers'", 'node:timers')],
    },
    {
      name: 'Should_Report_When_OsIsImported',
      code: "import os from 'node:os'",
      filename: PROD,
      errors: [importError('static import', "'node:os'", 'node:os')],
    },
    {
      name: 'Should_Report_When_ModuleIsImported',
      code: "import { createRequire } from 'node:module'",
      filename: PROD,
      errors: [importError('static import', "'node:module'", 'node:module')],
    },
    {
      name: 'Should_Report_When_TheNodeImportIsInATestFile',
      code: "import { createHash } from 'node:crypto'",
      filename: 'src/feature.test.ts',
      errors: [importError('static import', "'node:crypto'", 'node:crypto', 'createHash')],
    },
    {
      name: 'Should_Report_When_TheFileIsNotAListedPlatformFile',
      code: "import { createHash } from 'node:crypto'",
      filename: 'packages/app/src/platform.ts',
      options: [{ platformFiles: ['packages/other/src/platform.ts'] }],
      errors: [importError('static import', "'node:crypto'", 'node:crypto', 'createHash')],
    },
  ],
})
