import { it } from '@systemfsoftware/vitest'
import { Schema } from 'effect'
import { absurd } from 'effect/Function'
import * as Result from 'effect/Result'
import {
  DisagreedOnOrder,
  DisagreedOnSeeded,
  type DisagreementAttempt,
  NoDisagreement,
  SelectDisagreementAttempt,
} from '../select-disagreement-attempt.schema.js'
import { selectDisagreementAttempt } from '../select-disagreement-attempt.workflow.js'

const decisionOf = <A>(result: Result.Result<A, never>): A =>
  Result.match(result, {
    onFailure: (unreachable: never): A => absurd(unreachable),
    onSuccess: (decision: A): A => decision,
  })

const decideOf =
  (decide: typeof selectDisagreementAttempt.decide) =>
  (orderDisagrees: boolean, seededDisagrees: boolean): DisagreementAttempt =>
    decisionOf(decide(SelectDisagreementAttempt.make({ orderDisagrees, seededDisagrees })))

it.prop(
  '∀b_Disagreement_≡OnOrder',
  {
    of: [Schema.Boolean, Schema.Boolean],
    subject: selectDisagreementAttempt.decide,
    cover: {
      orderDisagrees: [(order) => order, 0.05],
      orderAgrees: [(order) => !order, 0.05],
    },
  },
  (subject, [orderDisagrees, seededDisagrees]) =>
    Schema.is(DisagreedOnOrder)(decideOf(subject)(orderDisagrees, seededDisagrees)) === orderDisagrees,
)

it.prop(
  '∀b_Disagreement_≡OnSeeded',
  {
    of: [Schema.Boolean, Schema.Boolean],
    subject: selectDisagreementAttempt.decide,
    cover: {
      seededDisagrees: [(order, seeded) => !order && seeded, 0.05],
      noSeededDisagreement: [(order, seeded) => order || !seeded, 0.05],
    },
  },
  (subject, [orderDisagrees, seededDisagrees]) =>
    Schema.is(DisagreedOnSeeded)(decideOf(subject)(orderDisagrees, seededDisagrees)) ===
      (!orderDisagrees && seededDisagrees),
)

it.prop(
  '∀b_Disagreement_≡None',
  {
    of: [Schema.Boolean, Schema.Boolean],
    subject: selectDisagreementAttempt.decide,
    cover: {
      neitherDisagrees: [(order, seeded) => !order && !seeded, 0.05],
      someDisagreement: [(order, seeded) => order || seeded, 0.05],
    },
  },
  (subject, [orderDisagrees, seededDisagrees]) =>
    Schema.is(NoDisagreement)(decideOf(subject)(orderDisagrees, seededDisagrees)) ===
      (!orderDisagrees && !seededDisagrees),
)
