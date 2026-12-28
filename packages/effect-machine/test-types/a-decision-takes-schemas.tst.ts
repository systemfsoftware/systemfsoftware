import { Workflow } from '@systemfsoftware/effect-machine'
import * as Data from 'effect/Data'
import type { Result } from 'effect/Result'
import * as S from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

const Family: unique symbol = Symbol.for('@systemfsoftware/effect-machine/test-types/Admission')

class Admit extends S.TaggedClass<Admit, { readonly brand: unique symbol }>()('Admit', { seats: S.Int }) {
  static readonly [Workflow.InstrumentationBrand] = {} as const
}

class Admitted extends S.TaggedClass<Admitted, { readonly brand: unique symbol }>()('Admitted', { seats: S.Int }) {
  readonly [Family] = Family
}

class TurnedAway extends S.TaggedClass<TurnedAway, { readonly brand: unique symbol }>()('TurnedAway', {}) {
  readonly [Family] = Family
}

class DoorClosed extends S.TaggedError<DoorClosed, { readonly brand: unique symbol }>()('DoorClosed', {}) {}

class PlainAdmit extends Data.TaggedClass('Admit')<{ readonly seats: number }> {}

class PlainDoorClosed extends Data.TaggedError('DoorClosed')<{}> {}

declare const decide: (command: Admit) => Result<Admitted | TurnedAway, DoorClosed>

const name = 'test.admit'
const command = Admit
const decision = S.Union([Admitted, TurnedAway])
const error = DoorClosed

describe('a decision takes schemas', () => {
  it('Should_Accept_When_CommandOutcomesAndErrorsAreSchemas', () => {
    expect(Workflow.make).type.toBeCallableWith({ name, command, decision, error, decide })
  })

  it('Should_Refuse_When_TheCommandHasNoSchemaAPropertyCanDrawFrom', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, decision, error, decide })
  })

  it('Should_Refuse_When_TheOutcomesHaveNoSchema', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, error, decide })
  })

  it('Should_Refuse_When_TheErrorsHaveNoSchema', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision, decide })
  })

  it('Should_Refuse_When_OnlyTypesAreGiven', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, labels: {}, decide })
    expect(Workflow.make).type.not.toBeCallableWith(name, decide)
  })

  it('Should_Refuse_When_ASchemaIsUndefined', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, command: undefined, decision, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision: undefined, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision, error: undefined, decide })
  })

  it('Should_Refuse_When_ASchemaIsNull', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, command: null, decision, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision: null, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision, error: null, decide })
  })

  it('Should_Refuse_When_ADataClassStandsForASchema', () => {
    expect(Workflow.make).type.not.toBeCallableWith({ name, command: PlainAdmit, decision, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision: PlainAdmit, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision, error: PlainDoorClosed, decide })
  })

  it('Should_Refuse_When_APlainObjectStandsForASchema', () => {
    const plain = { _tag: 'Admit', seats: 1 } as const
    expect(Workflow.make).type.not.toBeCallableWith({ name, command: plain, decision, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision: plain, error, decide })
    expect(Workflow.make).type.not.toBeCallableWith({ name, command, decision, error: plain, decide })
  })
})
