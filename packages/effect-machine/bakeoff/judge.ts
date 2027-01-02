import * as Duration from 'effect/Duration'
import * as Option from 'effect/Option'

// How one run is judged, for both sides. Recorded answers are good only for this exact file: its text is in their hash.

export const TSC_ARGS = ['--noEmit', '--pretty', 'false']

export const PLANT_MAY_TAKE = (secondsWithoutBug: number) =>
  Duration.max(Duration.minutes(10), Duration.seconds(secondsWithoutBug * 3))

export interface Ended {
  readonly code: number
  readonly said: string
  readonly warned: string
}

// The errors that say a value does not fit its type. Any other error, such as a missing file, a wrong setting or text that
// does not parse, stops the contest, so that a person looks at it.
const DOES_NOT_FIT = new Set(['2322', '2339', '2345', '2353', '2554', '2739', '2740', '2741', '2769'])

const ofTypes = (line: string) => DOES_NOT_FIT.has(/^\S+\(\d+,\d+\): error TS(\d+): /.exec(line)?.[1] ?? '')

/** What `tsc` says of a program, or nothing when it compiles. */
export const judgeTypes = ({ code, said, warned }: Ended) => {
  if (code === 0) return undefined
  const errors = said.split('\n').filter((line) => /\berror\b/.test(line) && !line.startsWith(' '))
  const refused = (code === 1 || code === 2) && warned === '' && errors.length > 0 && errors.every(ofTypes)
  return refused
    ? { level: 'typing' as const, said: errors[0] ?? '' }
    : { level: 'broken run' as const, said: `tsc ended with ${code}: ${said.slice(0, 300)} ${warned}` }
}

/** What the check of one side says. A prover that gives up is not a prover that found nothing. */
export const judgePlay = (
  { ended, limit, prover }: {
    readonly ended: Option.Option<Ended>
    readonly limit: Duration.Duration
    readonly prover: boolean
  },
) =>
  Option.match(ended, {
    onNone: () => ({
      level: prover ? 'inconclusive' as const : 'never' as const,
      said: `no answer in ${Duration.format(limit)}`,
    }),
    onSome: ({ code, said, warned }) => {
      const answer = said.split('\n').find((line) => /^(Found|Passed)\b/.test(line))
      if (code !== 0 || answer === undefined) {
        return { level: 'broken run' as const, said: `play ended with ${code}: ${said.slice(0, 300)} ${warned}` }
      }
      return { level: answer.startsWith('Found') ? 'check' as const : 'never' as const, said }
    },
  })
