import * as Arr from 'effect/Array'
import * as HashMap from 'effect/HashMap'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import { HandlingTypeId } from './Handling.js'
import type { RecordName } from './Handling.js'
import { answersOf, handlerOf } from './internal/answers.js'
import { decidedOver } from './internal/decided.js'
import type { Decided } from './internal/decided.js'
import { refuseSharedName } from './internal/tagged-data.js'
import { KeepingTypeId, OutlineTypeId } from './Keeping.js'
import type { Keeping, Moment, Outline } from './Keeping.js'
import { IllegalState } from './Lifecycle.schema.js'
import { MembersTypeId, PartTypeId } from './Part.js'
import type { AnyPart, CommandIn, EventIn, Part, RefusalOf } from './Part.js'
import type { Leftover, Tagged, TaggedSchema, TagOf } from './TaggedData.js'

export type AnyLifecycle = AnyPart & { readonly initial: Tagged; readonly [KeepingTypeId]: Keeping }

export type Roles = Readonly<Record<string, AnyLifecycle>>

export type StatesOf<Of extends Roles> = { readonly [Role in keyof Of]: Of[Role]['initial'] }

export type CommandsOf<Of extends Roles> = { readonly [Role in keyof Of]: CommandIn<Of[Role]> }

export type RefusalsOf<Of extends Roles, Sent> = {
  [Role in keyof Of & keyof Sent]: RefusalOf<Of[Role], TagOf<Sent[Role]>>
}[keyof Of & keyof Sent]

/** The states of all records before and after one decision, by role. */
export interface Seen<Of extends Roles, Command> {
  readonly before: StatesOf<Of>
  readonly after: StatesOf<Of>
  readonly command: Command
}

export interface Shape<Command extends TaggedSchema, Of extends Roles> {
  readonly name: string
  readonly command: Command
  readonly of: Of
  readonly always?: Readonly<Record<string, (seen: Seen<NoInfer<Of>, NoInfer<Command>['Type']>) => boolean>>
}

export interface Moved<Of extends Roles> {
  readonly states: StatesOf<Of>
  readonly events: ReadonlyArray<EventIn<Of[keyof Of]>>
}

export interface Together<Command, Of extends Roles, Refusal>
  extends Part<Command, never, { readonly [Tag in TagOf<Command>]: Refusal }, IllegalState, never>
{
  readonly [MembersTypeId]: ReadonlyArray<Of[keyof Of]>
  readonly decide: (
    states: StatesOf<Of>,
    command: Command,
    moment: Moment,
  ) => Result.Result<Moved<Of>, Refusal | IllegalState>
}

export type KeysOf<Sent> = Sent extends object ? keyof Sent : never

export interface Declared<Command, Of extends Roles> {
  readonly sends: <const Sent extends CommandsOf<Of>>(
    sends: (command: Command) => Sent & Leftover<Exclude<KeysOf<Sent>, keyof Of>, 'is not a record of this decision'>,
  ) => Together<Command, Of, RefusalsOf<Of, Sent>>
}

type States = Readonly<Record<string, Tagged>>

interface ReflectedShape {
  readonly name: string
  readonly command: TaggedSchema
  readonly of: Roles
  readonly always?: Readonly<
    Record<string, (seen: { readonly before: States; readonly after: States; readonly command: Tagged }) => boolean>
  >
}

/** Decides one command over several records: all of them are saved, or none. */
export function make<Command extends TaggedSchema, const Of extends Roles>(
  shape: Shape<Command, Of>,
): Declared<Command['Type'], Of>
export function make({ always = {}, command: schema, name, of }: ReflectedShape): object {
  const roles = Object.entries(of)
  const members = Arr.dedupe(Object.values(of))
  const outline: Outline = { keeps: [], commands: [schema], events: [], errors: [], hears: [] }
  refuseSharedName({ owner: `decision "${name}"`, parts: members })
  const answers = answersOf({
    errors: Arr.dedupe(members.flatMap((member) => member[KeepingTypeId].errors)),
    events: members.flatMap((member) => member.events),
  })

  return {
    sends: (sends: (command: Tagged) => Readonly<Record<string, Tagged>>) => {
      const planOf = (command: Tagged) => {
        const sent = sends(command)
        return roles.map(([role, lifecycle]) => {
          const part = Object.hasOwn(sent, role) ? sent[role] : undefined
          if (part === undefined) throw new TypeError(`"${name}" sends nothing to "${role}"`)
          return { role, lifecycle, command: part, kept: lifecycle[KeepingTypeId].recordFor(part) }
        })
      }
      type Plan = ReturnType<typeof planOf>

      const stateIn = (states: HashMap.HashMap<RecordName, Tagged>, { kept, lifecycle }: Plan[number]): Tagged =>
        Option.getOrElse(HashMap.get(states, kept.name), () => lifecycle.initial)
      const byRole = (states: HashMap.HashMap<RecordName, Tagged>, plan: Plan): States =>
        Object.fromEntries(plan.map((one) => [one.role, stateIn(states, one)]))

      const decideAll = (
        { before, command, moment, plan }: {
          readonly plan: Plan
          readonly before: HashMap.HashMap<RecordName, Tagged>
          readonly command: Tagged
          readonly moment: Moment
        },
      ): Result.Result<Decided, Tagged> =>
        Result.gen(function*() {
          let states = before
          const events: Array<Tagged> = []
          for (const one of plan) {
            const next = yield* one.lifecycle[KeepingTypeId].decide(stateIn(states, one), one.command, moment)
            states = HashMap.set(states, one.kept.name, next.state)
            events.push(...next.events)
          }
          const seen = { before: byRole(before, plan), after: byRole(states, plan), command }
          const broken = Object.entries(always).find(([, holds]) => !holds(seen))
          return broken === undefined
            ? { states, events }
            : yield* Result.fail(IllegalState.make({ lifecycle: name, issue: `the rule "${broken[0]}" does not hold` }))
        })

      return {
        [PartTypeId]: (refusals: never) => refusals,
        [MembersTypeId]: members,
        [OutlineTypeId]: outline,
        [HandlingTypeId]: handlerOf({
          commands: [schema],
          handle: (command) => {
            const plan = planOf(command)
            return {
              answers,
              run: decidedOver({
                records: plan.map(({ kept }) => kept),
                decide: (before, moment) => decideAll({ plan, before, command, moment }),
              }),
            }
          },
        }),
        name,
        commands: [schema],
        events: [],
        decide: (states: States, command: Tagged, moment: Moment) => {
          const plan = planOf(command)
          const before = HashMap.fromIterable(
            plan.map(({ kept, lifecycle, role }) => [kept.name, states[role] ?? lifecycle.initial]),
          )
          return Result.map(
            decideAll({ plan, before, command, moment }),
            (decided) => ({ states: byRole(decided.states, plan), events: decided.events }),
          )
        },
      }
    },
  }
}
