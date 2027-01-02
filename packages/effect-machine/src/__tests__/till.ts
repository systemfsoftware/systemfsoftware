import { Domain, Machine } from '@systemfsoftware/effect-machine'
import * as Duration from 'effect/Duration'
import * as Till from './till.schema.js'

const Shut = Machine.state(Till.Shut)
const Open = Machine.state(Till.Open)
const Blank = Machine.state(Till.Blank)
const Printed = Machine.state(Till.Printed)

export const LIMIT = 50_000

interface Payment {
  readonly held: number
  readonly cents: number
}

/** What one domain does, so that a test can get one thing wrong. */
export const right = {
  covers: ({ cents, held }: Payment) => cents <= held,
  needsManager: (cents: number) => cents > LIMIT,
  left: ({ cents, held }: Payment) => held - cents,
  prints: true,
  printsAfter: Duration.zero,
}

export const tillWith = (ways: typeof right) => {
  const till = Machine.record({
    name: 'Till',
    key: (command) => command.till,
    states: [Shut, Open],
    initial: Shut,
    commands: [Till.OpenTill, Till.PayIn, Till.PayOut],
    events: [Till.WasOpened, Till.WasPaidIn, Till.WasPaidOut],
    errors: {
      OpenTill: [Till.IsOpen],
      PayIn: [Till.IsShut],
      PayOut: [Till.IsShut, Till.TooLittle, Till.NeedsManager],
    },
  }).answers({
    Shut: {
      OpenTill: Machine.to(Open)(() => Open.enter({ cents: 0 }, [Till.WasOpened.make({})])),
      PayIn: () => Till.IsShut.make({}),
      PayOut: () => Till.IsShut.make({}),
    },
    Open: {
      OpenTill: () => Till.IsOpen.make({}),
      PayIn: Machine.to(Open)(({ cents: held }, { cents }) =>
        Open.enter({ cents: held + cents }, [Till.WasPaidIn.make({ cents })])
      ),
      PayOut: Machine.to(Open)(({ cents: held }, { cents, slip }) => {
        if (!ways.covers({ held, cents })) return Till.TooLittle.make({})
        if (ways.needsManager(cents)) return Till.NeedsManager.make({})
        return Open.enter({ cents: ways.left({ held, cents }) }, [Till.WasPaidOut.make({ slip, cents })])
      }),
    },
  })
  const slip = Machine.record({
    name: 'Slip',
    key: (command) => command.slip,
    states: [Blank, Printed],
    initial: Blank,
    commands: [Till.Print],
    events: [Till.WasPrinted],
    errors: {},
  }).answers({
    Blank: {
      Print: Machine.to(Printed)((_, { cents }) => Printed.enter({ cents }, [Till.WasPrinted.make({ cents })])),
    },
    Printed: {
      Print: Machine.to(Printed)((_, { cents }) => Printed.enter({ cents }, [Till.WasPrinted.make({ cents })])),
    },
  })
  const shop = Domain.make({
    name: 'Shop',
    asks: [Till.OpenTill, Till.PayIn, Till.PayOut],
    parts: [till, slip],
  }).when(({ send }) => ({
    WasOpened: Domain.publish,
    WasPaidIn: Domain.publish,
    WasPaidOut: ({ cents, slip: number }) =>
      ways.prints ? [send({ command: Till.Print.make({ slip: number, cents }), after: ways.printsAfter })] : [],
    WasPrinted: Domain.publish,
  }))
  return { shop, slip, till }
}
