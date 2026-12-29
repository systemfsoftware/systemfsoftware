import { createHash } from 'node:crypto'
import { describe, expect, it } from 'tstyche'

describe('the no-node preset', () => {
  it('Should_Refuse_When_ProcessGetBuiltinModuleIsReached', () => {
    expect(process.getBuiltinModule).type.toRaiseError(
      /Property 'getBuiltinModule' does not exist on type '"Node is not reachable from source\. Hash: [\s\S]*effect\/crypto\/Digest[\s\S]*NodeCrypto\.layerDigest/,
    )
  })

  it('Should_Refuse_When_GlobalThisProcessGetBuiltinModuleIsCalled', () => {
    expect(globalThis.process.getBuiltinModule('node:crypto')).type.toRaiseError(
      /Property 'getBuiltinModule' does not exist on type '"Node is not reachable from source\. Hash: [\s\S]*effect\/crypto\/Digest[\s\S]*NodeCrypto\.layerDigest/,
    )
  })

  it('Should_Refuse_When_RequireLoadsANodeModule', () => {
    expect(require('node:crypto')).type.toRaiseError(/Node is not reachable from source/)
  })

  it('Should_Refuse_WithTheFix_When_ACommonNamedExportIsCalled', () => {
    expect(createHash('sha256')).type.toRaiseError(
      /This expression is not callable[\s\S]*Hash: use const digest = yield\* Digest\.Digest[\s\S]*effect\/crypto\/Digest/,
    )
  })
})
