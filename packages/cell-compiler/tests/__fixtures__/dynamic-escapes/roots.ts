import { Result } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

type Decision = Result.Result<FirstDecision, FirstDecisionError>
const succeed = (value: string): Decision => Result.succeed(FirstDecision.make({ value }))
const accepted = <A>(value: A): string => String(value)
const asyncValue = async (): Promise<string> => 'later'
declare const unresolvedValue: () => string

export const randomness = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(`${command.value}:${Math.random()}`),
})
export const io = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    void fetch('https://example.com')
    return succeed(command.value)
  },
})
export const mutation = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    const values: Array<string> = []
    values.push(command.value)
    return succeed(values.join(','))
  },
})
export const asynchronous = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    void asyncValue()
    return succeed(command.value)
  },
})
export const assertion = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(command.value as string),
})
export const suppression = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    // @ts-expect-error -- deliberate unresolved proof fixture
    return succeed(missingValue(command.value))
  },
})
export const unresolved = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(unresolvedValue() || command.value),
})
export const dynamicImport = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    void import('../two-roots/schema.js')
    return succeed(command.value)
  },
})
export const dynamicEval = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (_command): Decision => succeed(accepted(eval('command.value'))),
})
export const dynamicFunction = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(accepted(Function('return "dynamic"')()) || command.value),
})
export const reflectiveConstruct = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(accepted(Reflect.construct(String, [command.value]))),
})
export const constructorTraversal = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(accepted(command.value.constructor.constructor('return "escape"')())),
})
export const nonLocalConstruction = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => succeed(new Date(0).toISOString() || command.value),
})
export const aliasedRandomness = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    const random = Math.random
    return succeed(`${command.value}:${random()}`)
  },
})
export const aliasedClock = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Decision => {
    const now = Date.now
    return succeed(`${command.value}:${now()}`)
  },
})
