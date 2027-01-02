import { Lifecycle } from '@systemfsoftware/effect-machine'
import { describe } from '@systemfsoftware/vitest'
import * as DateTime from 'effect/DateTime'
import * as Result from 'effect/Result'
import * as Schema from 'effect/Schema'
import * as Schemas from './tank.schema.js'

const Empty = Lifecycle.state(Schemas.Empty)
const Filling = Lifecycle.state(Schemas.Filling)
const Sealed = Lifecycle.state(Schemas.Sealed)
const { Pour, Poured, Seal, TankSealed, WasSealed } = Schemas

const tankSealed = () => TankSealed.make({})

const tank = Lifecycle.make({
  name: 'Tank',
  states: [Empty, Filling, Sealed],
  moves: { Empty: { Pour: [Filling] }, Filling: { Pour: [Filling], Seal: [Sealed] }, Sealed: {} },
  initial: Empty,
  key: () => 'only',
  commands: [Pour, Seal],
  events: [Poured, WasSealed],
  errors: { Pour: [TankSealed], Seal: [TankSealed] },
}).cells({
  Empty: {
    Pour: (_, { litres }) => Filling.enter({ litres, capacity: 10 }, [Poured.make({ litres })]),
    Seal: () => Lifecycle.stay(WasSealed.make({})),
  },
  Filling: {
    Pour: (filling, { litres }) =>
      Filling.enter({ ...filling, litres: filling.litres + litres }, [Poured.make({ litres })]),
    Seal: () => Sealed.enter({}, [WasSealed.make({})]),
  },
  Sealed: { Pour: tankSealed, Seal: tankSealed },
})

const noon = { now: DateTime.makeUnsafe('2027-01-02T12:00:00Z') }
const evening = { now: DateTime.makeUnsafe('2027-01-02T20:00:00Z') }

const isClosing = DateTime.isGreaterThan(noon.now)
const tankOfTheDayShift = Lifecycle.make({
  name: 'Tank of the day shift',
  states: [Empty, Sealed],
  moves: { Empty: { Seal: [Sealed] }, Sealed: {} },
  initial: Empty,
  key: () => 'only',
  commands: [Seal],
  events: [WasSealed],
  errors: { Seal: [TankSealed] },
})
  .guards({ Seal: (_, { now }) => isClosing(now) ? tankSealed() : undefined })
  .cells({
    Empty: { Seal: () => Sealed.enter({}, [WasSealed.make({})]) },
    Sealed: { Seal: () => Lifecycle.stay() },
  })
const pour = (litres: number) => Pour.make({ litres })
const seal = () => Seal.make({})

const after = (...commands: ReadonlyArray<typeof Schemas.TankCommand.Type>) =>
  commands.reduce(
    (answer, command) => answer.pipe(Result.flatMap(({ state }) => tank.decide(state, command, noon))),
    tank.decide(tank.initial, seal(), noon),
  )

const isIllegalState = Schema.is(Lifecycle.IllegalState)

const ruleBrokenBy = <A, E>(answer: Result.Result<A, E>) =>
  answer.pipe(
    Result.match({
      onFailure: (error) => isIllegalState(error) ? error.lifecycle : error,
      onSuccess: (made) => made,
    }),
  )

describe('Lifecycle', (it) => {
  it('Should_ReturnTheNextStateWithItsEvents_When_CellMoves', function*({ expect }) {
    yield* expect(after(pour(4), pour(3))).toEqual(
      Result.succeed({ state: { _tag: 'Filling', litres: 7, capacity: 10 }, events: [Poured.make({ litres: 3 })] }),
    )
  })

  it('Should_KeepTheStateAndReturnItsEvents_When_CellStays', function*({ expect }) {
    yield* expect(after(seal())).toEqual(Result.succeed({ state: { _tag: 'Empty' }, events: [WasSealed.make({})] }))
  })

  it('Should_ReturnTheDeclaredError_When_CellRefuses', function*({ expect }) {
    yield* expect(after(pour(1), seal(), pour(1))).toEqual(Result.fail(TankSealed.make({})))
  })

  it('Should_RefuseInEveryState_When_GuardRefuses', function*({ expect }) {
    const { decide, initial } = tankOfTheDayShift
    const sealed = decide(initial, seal(), noon)
    yield* expect({
      byDay: sealed,
      eveningWhileEmpty: decide(initial, seal(), evening),
      eveningOnceSealed: sealed.pipe(Result.flatMap(({ state }) => decide(state, seal(), evening))),
    }).toEqual({
      byDay: Result.succeed({ state: { _tag: 'Sealed' }, events: [WasSealed.make({})] }),
      eveningWhileEmpty: Result.fail(TankSealed.make({})),
      eveningOnceSealed: Result.fail(TankSealed.make({})),
    })
  })

  it('Should_RefuseToMakeTheState_When_FieldBreaksItsSchema', function*({ expect }) {
    yield* expect(ruleBrokenBy(after(pour(-1)))).toEqual('Tank')
  })

  it('Should_RefuseToMakeTheState_When_FieldsDisagree', function*({ expect }) {
    yield* expect(ruleBrokenBy(after(pour(10), pour(1)))).toEqual('Tank')
  })

  it('Should_RestoreOnlyALegalState_When_StoredRowIsRead', function*({ expect }) {
    const stored = [
      { _tag: 'Filling', litres: 10, capacity: 10 },
      { _tag: 'Filling', litres: 11, capacity: 10 },
      { _tag: 'Filling', litres: 'ten', capacity: 10 },
      { _tag: 'Leaking' },
      'not a row',
    ].map((row) => ruleBrokenBy(tank.restore(row)))
    yield* expect(stored).toEqual([{ _tag: 'Filling', litres: 10, capacity: 10 }, 'Tank', 'Tank', 'Tank', 'Tank'])
  })

  it('Should_GoOnFromTheStoredState_When_RestoredStateIsGivenACommand', function*({ expect }) {
    const restored = tank.restore({ _tag: 'Filling', litres: 2, capacity: 10 })
    const answer = restored.pipe(Result.flatMap((state) => tank.decide(state, pour(3), noon)))
    yield* expect(answer).toEqual(
      Result.succeed({ state: { _tag: 'Filling', litres: 5, capacity: 10 }, events: [Poured.make({ litres: 3 })] }),
    )
  })

  it('Should_RefuseTheDeclaration_When_TwoStatesShareOneTag', function*({ expect }) {
    const declare = () =>
      Lifecycle.make({
        name: 'Twin',
        states: [Empty, Empty],
        moves: { Empty: {} },
        initial: Empty,
        key: () => 'only',
        commands: [],
        events: [],
        errors: {},
      })
    yield* expect(declare).toThrow('lifecycle "Twin": two states share the _tag "Empty"')
  })
})
