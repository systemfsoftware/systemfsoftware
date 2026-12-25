import type { DecisionUseContext } from './decision-context.js'
import { collectOutcomeCalls } from './whole-answer-calls.js'
import { classifyOccurrences } from './whole-answer-classify.js'
import { checkEffectErrors } from './whole-answer-effects.js'
import { droppedMessage, listMessage } from './whole-answer-messages.js'
import { outcomeOccurrences } from './whole-answer-taint.js'

export const checkWholeAnswers = (context: DecisionUseContext): void => {
  const calls = collectOutcomeCalls(context)
  if (calls.length === 0) return
  const occurrences = outcomeOccurrences(context, calls)
  const states = classifyOccurrences(context, calls, occurrences)
  for (const call of calls) {
    const state = states.get(call)
    if (state === undefined) continue
    if (state.uses === 0) {
      const message = droppedMessage(call.decisionName)
      context.report(call.yieldNode, 'whole-answer', message.found, message.fix)
      state.reported = true
    } else if (
      call.shape.list && !state.listRead && !state.reported && state.listLengthOnly !== null
    ) {
      const message = listMessage(call.decisionName, 'is only checked for its length')
      context.report(state.listLengthOnly, 'whole-answer', message.found, message.fix)
      state.reported = true
    }
    if (state.reported) continue
    checkEffectErrors(context, call, (node, found, fix) => {
      state.reported = true
      context.report(node, 'whole-answer', found, fix)
    })
  }
}
