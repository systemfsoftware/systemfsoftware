/** What the shop and the payment provider wrote down. Nothing here comes from the machine. */
export interface Records {
  readonly orders: ReadonlyArray<{ readonly id: string; readonly seat: number }>
  readonly charges: ReadonlyArray<{ readonly order: string; readonly amount: number }>
  readonly refunds: ReadonlyArray<{ readonly order: string; readonly amount: number }>
  readonly tickets: ReadonlyArray<{ readonly order: string }>
  /** Cancellations recorded before a ticket was. */
  readonly cancellations: ReadonlyArray<{ readonly order: string }>
  readonly told: ReadonlyArray<{ readonly order: string; readonly outcome: Outcome }>
  /** Orders whose saved step a new version would not read. */
  readonly refused: ReadonlyArray<{ readonly order: string }>
  /** Orders whose worker died while it ran them. */
  readonly died: ReadonlyArray<{ readonly order: string }>
}

export type Outcome = 'Ticket' | 'Declined' | 'Expired' | 'Cancelled'

export const RULES = {
  paidOnce: 'an order with a ticket has exactly one completed charge and no refund',
  moneyBack: 'an order without a ticket has all its money back',
  cancelled: 'an order whose cancellation was accepted has no ticket',
  told: 'the buyer was told what happened',
  ended: 'every order ends within two minutes after the faults stop',
} as const

export type Rule = keyof typeof RULES

export interface Broken {
  readonly rule: Rule
  readonly order: string
  /** Whether the README already says this can happen. It never changes the verdict. */
  readonly inReadme: boolean
}

export interface Coverage {
  /** Aimed moments, and whether the records confirm that each was reached. */
  readonly moments: ReadonlyArray<{ readonly name: string; readonly reached: boolean }>
  /** Orders with random faults, and how many of them met each fault. */
  readonly orders: number
  readonly faults: ReadonlyArray<{ readonly name: string; readonly orders: number }>
}

export type Verdict =
  | { readonly answer: 'HOLDS' }
  | { readonly answer: 'BROKEN'; readonly rules: ReadonlyArray<Broken> }
  | { readonly answer: 'NOT TESTED'; readonly missed: ReadonlyArray<string> }

const ENOUGH_ORDERS = 200
const ENOUGH_FOR_EACH_FAULT = 20

const sum = (rows: ReadonlyArray<{ readonly amount: number }>): number =>
  rows.reduce((total, { amount }) => total + amount, 0)

/** Every order that breaks a rule, once for each rule it breaks. */
export const broken = (records: Records): ReadonlyArray<Broken> =>
  records.orders.flatMap(({ id }) => {
    const of = <Row extends { readonly order: string }>(rows: ReadonlyArray<Row>) =>
      rows.filter(({ order }) => order === id)
    const charges = of(records.charges)
    const refunds = of(records.refunds)
    const hasTicket = of(records.tickets).length > 0
    const cancelled = of(records.cancellations).length > 0
    const told = of(records.told)
    const isTrue: Record<Outcome, boolean> = {
      Ticket: hasTicket,
      Declined: !hasTicket && charges.length === 0,
      Expired: !hasTicket,
      Cancelled: !hasTicket && cancelled,
    }
    const holds: Record<Rule, boolean> = {
      paidOnce: !hasTicket || (charges.length === 1 && refunds.length === 0),
      moneyBack: hasTicket || sum(charges) === sum(refunds),
      cancelled: !cancelled || !hasTicket,
      told: told.every(({ outcome }) => isTrue[outcome]),
      ended: told.length > 0,
    }
    // The README says that events are not saved, and that a new version refuses a step saved by an old one.
    const forgotten = refunds.length === 0 && of(records.died).length > 0
    const stranded = told.length === 0 && of(records.refused).length > 0
    const inReadme: Record<Rule, boolean> = {
      paidOnce: false,
      moneyBack: stranded,
      cancelled: forgotten,
      told: false,
      ended: stranded,
    }
    const rules: ReadonlyArray<Rule> = ['paidOnce', 'moneyBack', 'cancelled', 'told', 'ended']
    return rules.filter((rule) => !holds[rule]).map((rule) => ({ rule, order: id, inReadme: inReadme[rule] }))
  })

/** Seats sold twice. The package never claims to coordinate separate orders, so this stays out of the verdict. */
export const seatsSoldTwice = ({ orders, tickets }: Records): ReadonlyArray<number> => {
  const sold = tickets.flatMap(({ order }) => orders.filter(({ id }) => id === order).map(({ seat }) => seat))
  return [...new Set(sold.filter((seat, index) => sold.indexOf(seat) !== index))]
}

/** What the run failed to try. */
const untested = ({ faults, moments, orders }: Coverage): ReadonlyArray<string> => [
  ...moments.filter(({ reached }) => !reached).map(({ name }) => `never reached: ${name}`),
  ...(orders < ENOUGH_ORDERS ? [`only ${orders} orders with random faults, and ${ENOUGH_ORDERS} are needed`] : []),
  ...faults.filter((fault) => fault.orders < ENOUGH_FOR_EACH_FAULT)
    .map((fault) => `only ${fault.orders} orders met "${fault.name}", and ${ENOUGH_FOR_EACH_FAULT} are needed`),
]

export const verdict = (
  { coverage, records }: { readonly records: ReadonlyArray<Records>; readonly coverage: Coverage },
): Verdict => {
  const rules = records.flatMap(broken)
  if (rules.length > 0) return { answer: 'BROKEN', rules }
  const missed = untested(coverage)
  return missed.length > 0 ? { answer: 'NOT TESTED', missed } : { answer: 'HOLDS' }
}
