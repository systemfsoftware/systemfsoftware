import * as Verify from '@alchemy.run/domain/Verify'
import * as NodeRuntime from '@effect/platform-node/NodeRuntime'
import * as NodeServices from '@effect/platform-node/NodeServices'
import * as Argument from 'effect/cli/Argument'
import * as Command from 'effect/cli/Command'
import * as Console from 'effect/Console'
import * as Effect from 'effect/Effect'
import * as FileSystem from 'effect/FileSystem'
import * as Path from 'effect/Path'
import { check as bank } from './bank.check.ts'
import { check as orderTaking } from './order.check.ts'

const provedWrong = ({ rules }: Verify.Report) => rules.filter(({ unproved }) => unproved?.verdict._tag === 'Violated')
const broken = ({ changes, rules }: Verify.Report) =>
  [...rules, ...changes].filter(({ standing }) => standing === 'broken')
const namesOf = (rules: ReadonlyArray<{ readonly name: string }>) => rules.map(({ name }) => name).join(', ')

const answerTo = (report: Verify.Report) => {
  if (broken(report).length > 0) return `Found ${namesOf(broken(report))}`
  if (provedWrong(report).length > 0) {
    return `Found by its prover, in a run that passed: ${namesOf(provedWrong(report))}`
  }
  return `Passed ${Verify.render(report).split('\n').find((line) => line.includes(' sequences, '))}`
}
const answerOf = (failure: Verify.VerifyError | Verify.NotVerified) => {
  if (failure._tag === 'VerifyError') return `Unfinished ${failure.message.trim().split('\n')[0]}`
  const { report } = failure
  if (broken(report).length + provedWrong(report).length > 0) return answerTo(report)
  return report.undone.length > 0
    ? `Unfinished ${report.undone.join('; ')}`
    : 'Found a run that the real model does not agree with'
}

const keep = Effect.fnUntraced(function*(text: string) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const here = yield* path.fromFileUrl(new URL('.', import.meta.url))
  yield* fs.writeFileString(path.join(here, 'report.txt'), text)
})

const play = Command.make(
  'play',
  { domain: Argument.Literals('domain', ['bank', 'order-taking']) },
  ({ domain }) =>
    (domain === 'bank' ? bank : orderTaking)().pipe(
      Effect.matchEffect({
        onSuccess: (report) => Effect.andThen(keep(Verify.render(report)), Console.log(answerTo(report))),
        onFailure: (failure) =>
          Effect.andThen(
            keep(failure._tag === 'VerifyError' ? failure.message : Verify.render(failure.report)),
            Console.log(answerOf(failure)),
          ),
      }),
    ),
)

Command.run(play, { version: '1' }).pipe(Effect.provide(NodeServices.layer), NodeRuntime.runMain)
