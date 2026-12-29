import { Failure } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import * as S from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

class ImpossibleState extends Failure.Defect('ImpossibleState', {
  detail: S.String,
}) {}

class BoundaryError extends S.TaggedError<BoundaryError>()('BoundaryError', {
  cause: S.Unknown,
}) {}

class NoCauseError extends S.TaggedError<NoCauseError>()('NoCauseError', {
  detail: S.String,
}) {}

class PortError extends S.TaggedError<PortError>()('PortError', {
  cause: S.Unknown,
}) {}

describe('Failure.die', () => {
  it('Should_Accept_When_TheDefectIsDeclaredWithDefect', () => {
    expect(Failure.die(new ImpossibleState({ detail: 'settled without an outcome' }))).type.not.toRaiseError()
  })

  it('Should_Refuse_When_TheDefectIsAString', () => {
    expect(Failure.die('settled without an outcome')).type.toRaiseError(
      /this failure can happen without a bug: return it as a typed error/,
    )
  })

  it('Should_Refuse_When_TheDefectIsAPlainError', () => {
    expect(Failure.die(new Error('settled without an outcome'))).type.toRaiseError(
      /this failure can happen without a bug: return it as a typed error/,
    )
  })

  it('Should_Refuse_When_TheDefectIsABoundaryError', () => {
    expect(Failure.die(new BoundaryError({ cause: 'not an invariant' }))).type.toRaiseError(
      /this failure can happen without a bug: return it as a typed error/,
    )
  })
})

describe('Failure.encodeJson', () => {
  it('Should_Accept_When_TheValueIsJson', () => {
    expect(Failure.encodeJson({ detail: 'x', values: [1, true, null] })).type.toBe<string>()
  })

  it('Should_Refuse_When_TheValueIsNotJson', () => {
    expect(Failure.encodeJson({ detail: new Date() })).type.toRaiseError()
  })
})

describe('Failure.wrap', () => {
  it('Should_Accept_When_ThePortErrorHoldsTheCaughtFailureAsCause', () => {
    expect(Failure.wrap(Effect.fail('port failed'), (cause) => new PortError({ cause }))).type.not.toRaiseError()
  })

  it('Should_Refuse_When_ThePortErrorHasNoCauseField', () => {
    expect(Failure.wrap(Effect.fail('port failed'), (cause) => new NoCauseError({ detail: `${cause}` }))).type
      .toRaiseError(/cause/)
  })
})
