import { describe, expect, it } from 'tstyche'

const message =
  /Property 'getBuiltinModule' does not exist on type '"Node is not reachable from source\. Hash: [\s\S]*effect\/crypto\/Digest[\s\S]*NodeCrypto\.layerDigest/

describe('the no-node preset', () => {
  it('Should_Refuse_When_ProcessGetBuiltinModuleIsReached', () => {
    expect(process.getBuiltinModule).type.toRaiseError(message)
  })

  it('Should_Refuse_When_GlobalThisProcessGetBuiltinModuleIsCalled', () => {
    expect(globalThis.process.getBuiltinModule('node:crypto')).type.toRaiseError(message)
  })

  it('Should_Refuse_When_RequireLoadsANodeModule', () => {
    expect(require('node:crypto')).type.toRaiseError(/Node is not reachable from source/)
  })
})
