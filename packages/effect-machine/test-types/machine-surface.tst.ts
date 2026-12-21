import { Machine, Transition } from '@systemfsoftware/effect-machine'
import * as Effect from 'effect/Effect'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import { describe, expect, it } from 'tstyche'

const Polling = Schema.Struct({ nextPollAtMillis: Schema.Number })
const Waiting = Schema.Struct({ deadlineAtMillis: Schema.Number })
const Settled = Schema.Struct({ value: Schema.String })
const States = { Polling, Waiting, Settled }
const Input = Schema.Struct({ startedAtMillis: Schema.Number })

const draft = Machine.define({
  id: 'probe',
  version: 1,
  input: Input,
  states: States,
  initial: 'Polling',
  final: ['Settled'],
  events: {},
  context: () => ({ nextPollAtMillis: 10 }),
  onRejected: () => Effect.void,
})

const wired = Machine.wire(draft, {
  Polling: (context) =>
    Machine.after({
      name: 'poll',
      at: (inner) => {
        expect(inner).type.toBe<{ readonly nextPollAtMillis: number }>()
        return inner.nextPollAtMillis + context.nextPollAtMillis
      },
      to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
    }),
  Waiting: () =>
    Machine.after({
      name: 'deadline',
      at: (inner) => inner.deadlineAtMillis,
      to: () => Transition.to('Settled', { value: 'done' }),
    }),
})

describe('Machine construction', () => {
  it('Should_InferTheWireContext_When_UsingAfter', () => {
    expect(wired).type.toHaveProperty('id')
  })

  it('Should_RefuseAnExtraWireKey_When_AStateIsFinal', () => {
    expect(Machine.wire).type.not.toBeCallableWith(draft, {
      Polling: () =>
        Machine.after({
          name: 'poll',
          at: () => 1,
          to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
        }),
      Waiting: () =>
        Machine.after({
          name: 'deadline',
          at: () => 2,
          to: () => Transition.to('Settled', { value: 'done' }),
        }),
      Settled: () =>
        Machine.after({
          name: 'never',
          at: () => 3,
          to: () => Transition.to('Settled', { value: 'done' }),
        }),
    })
  })

  it('Should_RefuseTheWrongInitialContext_When_DefiningASMachine', () => {
    expect(Machine.define).type.not.toBeCallableWith({
      id: 'bad',
      version: 1,
      input: Input,
      states: States,
      initial: 'Polling',
      final: ['Settled'],
      events: {},
      context: () => ({ deadlineAtMillis: 10 }),
      onRejected: () => Effect.void,
    })
  })

  it('Should_RefuseAWrongFinalHandlerContext_When_Finalizing', () => {
    expect(Machine.finalize).type.not.toBeCallableWith(wired, {
      Settled: (context: { readonly wrong: number }) => Result.succeed(context.wrong),
    })
  })

  it('Should_InferContextsThroughEntries_When_TwoTimersShareAState', () => {
    const entriesWired = Machine.wire(draft, {
      Polling: () =>
        Machine.entries(
          Machine.after({
            name: 'poll',
            at: (inner) => inner.nextPollAtMillis,
            to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
          }),
          Machine.after({
            name: 'poll-two',
            at: (inner) => inner.nextPollAtMillis + 1,
            to: () => Transition.to('Waiting', { deadlineAtMillis: 20 }),
          }),
        ),
      Waiting: () =>
        Machine.entries(
          Machine.after({
            name: 'deadline',
            at: (inner) => inner.deadlineAtMillis,
            to: () => Transition.to('Settled', { value: 'done' }),
          }),
          Machine.after({
            name: 'deadline-two',
            at: (inner) => inner.deadlineAtMillis + 1,
            to: () => Transition.to('Settled', { value: 'done' }),
          }),
        ),
    })
    expect(entriesWired).type.toHaveProperty('id')
  })

  it('Should_InferConcreteFinalOutput_When_Finalized', () => {
    const sealed = Machine.finalize(wired, {
      Settled: (context) => Result.succeed(context.value),
    })
    expect(sealed).type.toBeAssignableTo<typeof sealed>()
  })
})
