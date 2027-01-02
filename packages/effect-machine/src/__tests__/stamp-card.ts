import { Domain, Machine } from '@systemfsoftware/effect-machine'
import * as DateTime from 'effect/DateTime'
import * as Card from './stamp-card.schema.js'

const Fresh = Machine.state(Card.Fresh)
const Started = Machine.state(Card.Started)

const stamp = (stamps: number, { now }: Machine.Moment) => {
  const day = DateTime.formatIsoDateUtc(now)
  return Started.enter({ day, stamps }, [Card.WasStamped.make({ day })])
}

const card = Machine.record({
  name: 'Card',
  key: (command) => command.card,
  states: [Fresh, Started],
  initial: Fresh,
  commands: [Card.Visit],
  events: [Card.WasStamped],
  errors: { Visit: [Card.AlreadyToday] },
}).answers({
  Fresh: { Visit: Machine.to(Started)((_state, _command, moment) => stamp(1, moment)) },
  Started: {
    Visit: Machine.to(Started)(({ day, stamps }, _command, moment) =>
      day === DateTime.formatIsoDateUtc(moment.now) ? Card.AlreadyToday.make({}) : stamp(stamps + 1, moment)
    ),
  },
})

/** One stamp a day, for each card. */
export const cafe = Domain.make({ name: 'Cafe', asks: [Card.Visit], parts: [card] }).when(() => ({
  WasStamped: Domain.publish,
}))
