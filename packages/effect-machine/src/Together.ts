import * as Arr from 'effect/Array'
import * as Equal from 'effect/Equal'
import * as Option from 'effect/Option'
import * as Result from 'effect/Result'
import { HandlingTypeId } from './Handling.js'
import { answersOf, handlerOf } from './internal/answers.js'
import { decidedOver } from './internal/decided.js'
import type { Decided } from './internal/decided.js'
import { KeepingTypeId } from './Keeping.js'
import type { Keeping, Kept } from './Keeping.js'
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
  ) => Result.Result<Moved<Of>, Refusal | IllegalState>
}

export interface Declared<Command, Of extends Roles> {
  readonly sends: <const Sent extends CommandsOf<Of>>(
    sends: (command: Command) => Sent & Leftover<Exclude<keyof Sent, keyof Of>, 'is not a record of this decision'>,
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
  const answers = answersOf({
    errors: Arr.dedupe(members.flatMap((member) => member[KeepingTypeId].errors)),
    events: members.flatMap((member) => member.events),
  })
  const byRole = (states: ReadonlyArray<Tagged>): States =>
    Object.fromEntries(Arr.zipWith(roles, states, ([role], state) => [role, state]))

  return {
    sends: (sends: (command: Tagged) => Readonly<Record<string, Tagged>>) => {
      const planOf = (command: Tagged) => {
        const sent = sends(command)
        return roles.map(([role, lifecycle]) => {
          const part = Object.hasOwn(sent, role) ? sent[role] : undefined
          if (part === undefined) throw new TypeError(`"${name}" sends nothing to "${role}"`)
          return { lifecycle, command: part, kept: lifecycle[KeepingTypeId].recordFor(part) }
        })
      }
      const decideAll = (
        { before, command, plan }: {
          readonly plan: ReturnType<typeof planOf>
          readonly before: ReadonlyArray<Tagged>
          readonly command: Tagged
        },
      ): Result.Result<Decided<ReadonlyArray<Tagged>>, Tagged> =>
        Result.gen(function*() {
          const moved: Array<{ readonly name: Kept['name']; readonly state: Tagged }> = []
          const events: Array<Tagged> = []
          const latest = (kept: Kept, state: Tagged) =>
            Option.match(Arr.findLast(moved, (one) => Equal.equals(one.name, kept.name)), {
              onNone: () => state,
              onSome: (one) => one.state,
            })
          for (const [{ command: part, kept, lifecycle }, state] of Arr.zip(plan, before)) {
            const next = yield* lifecycle[KeepingTypeId].decide(latest(kept, state), part)
            moved.push({ name: kept.name, state: next.state })
            events.push(...next.events)
          }
          const states = Arr.zipWith(plan, before, ({ kept }, state) => latest(kept, state))
          const seen = { before: byRole(before), after: byRole(states), command }
          const broken = Object.entries(always).find(([, holds]) => !holds(seen))
          return broken === undefined
            ? { states, events }
            : yield* Result.fail(IllegalState.make({ lifecycle: name, issue: `the rule "${broken[0]}" does not hold` }))
        })

      return {
        [PartTypeId]: (refusals: never) => refusals,
        [MembersTypeId]: members,
        [HandlingTypeId]: handlerOf({
          commands: [schema],
          handle: (command) => {
            const plan = planOf(command)
            return {
              answers,
              run: decidedOver({
                records: plan.map(({ kept }) => kept),
                decide: (before) => decideAll({ plan, before, command }),
              }),
            }
          },
        }),
        name,
        commands: [schema],
        events: [],
        decide: (states: States, command: Tagged) =>
          Result.map(
            decideAll({
              plan: planOf(command),
              before: roles.map(([role, { initial }]) => states[role] ?? initial),
              command,
            }),
            (decided) => ({ states: byRole(decided.states), events: decided.events }),
          ),
      }
    },
  }
}
