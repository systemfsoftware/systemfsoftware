import { it } from '@systemfsoftware/vitest'
import { Equal, Result, Schema } from 'effect'
import { judgeTempoAnswer } from '../../artifacts/workflows/src/judge-tempo-answer.workflow.js'
import { JudgeTempoAnswer, TempoAnswerComplete, TempoBodyDecoded } from '../judge-tempo-answer.workflow.js'
import { SpanRecord } from '../TraceGraph.schema.js'

it.prop(
  '∀spans_TempoComplete_=SameSpans',
  {
    of: [Schema.Array(SpanRecord)],
    subject: judgeTempoAnswer,
    cover: {
      empty: [(spans: ReadonlyArray<SpanRecord>) => spans.length === 0, 0.05],
      populated: [(spans: ReadonlyArray<SpanRecord>) => spans.length > 0, 0.05],
    },
  },
  (subject, [spans]) => {
    const result = subject(JudgeTempoAnswer.make({ body: TempoBodyDecoded.make({ spans, status: 'COMPLETE' }) }))
    return Result.isSuccess(result) && Schema.is(TempoAnswerComplete)(result.success) &&
      Equal.equals(result.success.spans, spans)
  },
)
