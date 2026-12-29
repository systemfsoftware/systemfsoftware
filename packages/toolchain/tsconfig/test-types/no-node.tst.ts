import { createCipheriv, createHash, createHmac, pbkdf2Sync, sign } from 'node:crypto'
import { describe, expect, it } from 'tstyche'

describe('the no-node preset', () => {
  it('Should_Refuse_When_ProcessGetBuiltinModuleIsReached', () => {
    expect(process.getBuiltinModule).type.toRaiseError(
      /Property 'getBuiltinModule' does not exist on type '"Node is not reachable from source\. Hash: [\s\S]*effect.crypto.Digest[\s\S]*NodeCrypto\.layerDigest/,
    )
  })

  it('Should_Refuse_When_GlobalThisProcessGetBuiltinModuleIsCalled', () => {
    expect(globalThis.process.getBuiltinModule('node:crypto')).type.toRaiseError(
      /Property 'getBuiltinModule' does not exist on type '"Node is not reachable from source\. Hash: [\s\S]*effect.crypto.Digest[\s\S]*NodeCrypto\.layerDigest/,
    )
  })

  it('Should_Refuse_When_RequireLoadsANodeModule', () => {
    expect(require('node:crypto')).type.toRaiseError(/Node is not reachable from source/)
  })

  it('Should_Refuse_WithTheFix_When_ACommonNamedExportIsCalled', () => {
    expect(createHash('sha256')).type.toRaiseError(
      /This expression is not callable[\s\S]*Hash: use const digest = yield\* Digest\.Digest[\s\S]*effect.crypto.Digest/,
    )
  })

  it('Should_Refuse_WithTheMacFix_When_CreateHmacIsCalled', () => {
    expect(createHmac('sha256', 'k')).type.toRaiseError(
      /This expression is not callable[\s\S]*effect.crypto.Mac[\s\S]*Mac\.key\(Mac\.hmacSha256, secretBytes\)/,
    )
  })

  it('Should_Refuse_WithTheKdfFix_When_Pbkdf2SyncIsCalled', () => {
    expect(pbkdf2Sync('secret', 'salt', 1, 16, 'sha256')).type.toRaiseError(
      /This expression is not callable[\s\S]*effect.crypto.Kdf[\s\S]*Kdf\.pbkdf2Sha256/,
    )
  })

  it('Should_Refuse_WithTheSignatureFix_When_SignIsCalled', () => {
    expect(sign('sha256', new Uint8Array())).type.toRaiseError(
      /This expression is not callable[\s\S]*effect.crypto.Signature[\s\S]*signature\.sign\(privateKey, data\)/,
    )
  })

  it('Should_Refuse_WithTheAeadFix_When_CreateCipherivIsCalled', () => {
    expect(createCipheriv('aes-256-gcm', new Uint8Array(32), new Uint8Array(12))).type.toRaiseError(
      /This expression is not callable[\s\S]*effect.crypto.Aead[\s\S]*Aead\.aes256Gcm/,
    )
  })
})
