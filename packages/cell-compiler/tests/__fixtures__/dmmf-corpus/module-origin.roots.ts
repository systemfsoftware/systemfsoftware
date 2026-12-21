import { Array, Match, Option, Result, Schema } from 'effect'
import { FirstDecision, FirstDecisionError, TwoRootsCommand } from '../two-roots/schema.js'
import { Workflow } from '../two-roots/workflow-barrel.js'

const Date = { now: (): number => 1 }
const fetch = (value: string): string => value
const viaArray = (value: string): ReadonlyArray<string> => Array.map([value], (entry) => entry)
const viaOption = (value: string): string => Option.getOrElse(Option.some(value), () => '')
const viaMatch = (value: string): string =>
  Match.value(value).pipe(
    Match.when('expected', () => 'expected'),
    Match.orElse(() => value),
  )
const viaSchema = (value: string) => Schema.decodeResult(Schema.String)(value)
const suppressionText = '@ts-expect-error'
const presentationValue = 'outside the pure graph'
export { presentationValue }

export const canonicalOrigins = Workflow.make({
  command: TwoRootsCommand,
  decision: FirstDecision,
  error: FirstDecisionError,
  decide: (command): Result.Result<FirstDecision, FirstDecisionError> => {
    const decoded = viaSchema(command.value)
    return Result.succeed(FirstDecision.make({
      value: [
        ...viaArray(command.value),
        viaOption(command.value),
        viaMatch(command.value),
        Result.getOrElse(decoded, () => ''),
        String(Date.now()),
        fetch(command.value),
        suppressionText,
      ].join(':'),
    }))
  },
})
