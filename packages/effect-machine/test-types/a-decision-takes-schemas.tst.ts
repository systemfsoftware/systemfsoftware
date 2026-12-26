import { Workflow } from '@systemfsoftware/effect-machine'
import type { Result } from 'effect/Result'
import * as S from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

const Family: unique symbol = Symbol.for('@systemfsoftware/effect-machine/test-types/Admission')

class Admit extends S.TaggedClass<Admit, { readonly brand: unique symbol }>()('Admit', { seats: S.Int }) {}

class Admitted extends S.TaggedClass<Admitted, { readonly brand: unique symbol }>()('Admitted', { seats: S.Int }) {
  readonly [Family] = Family
}

class TurnedAway extends S.TaggedClass<TurnedAway, { readonly brand: unique symbol }>()('TurnedAway', {}) {
  readonly [Family] = Family
}

class DoorClosed extends S.TaggedError<DoorClosed, { readonly brand: unique symbol }>()('DoorClosed', {}) {}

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
  })
})
