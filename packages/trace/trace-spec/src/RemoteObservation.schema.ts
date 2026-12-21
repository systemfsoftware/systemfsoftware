import { Transition, type TransitionDirective } from '@systemfsoftware/effect-machine'
import { Match, Result } from 'effect'
import { absurd } from 'effect/Function'
import type {
  AbsentContext,
  FailedContext,
  PollingContext,
  ReadFact,
  SettledContext,
  UnfinishedContext,
  WaitingContext,
} from './RemoteObservation.js'
import { SettleRemoteRead, settleRemoteRead, type SettleRemoteReadDecision } from './settle-remote-read.workflow.js'

export type RemoteDirective =
  | TransitionDirective<'Polling', PollingContext>
  | TransitionDirective<'Waiting', WaitingContext>
  | TransitionDirective<'Settled', SettledContext>
  | TransitionDirective<'Absent', AbsentContext>
  | TransitionDirective<'Unfinished', UnfinishedContext>
  | TransitionDirective<'Failed', FailedContext>

const settlementOf = (command: SettleRemoteRead): SettleRemoteReadDecision =>
  Result.match(settleRemoteRead.decide(command), {
    onFailure: (unreachable: never): SettleRemoteReadDecision => absurd(unreachable),
    onSuccess: (decision): SettleRemoteReadDecision => decision,
  })

const pollingContextOf = (
  context: PollingContext | WaitingContext,
  observed: PollingContext['observed'],
): PollingContext => ({
  traceId: context.traceId,
  startedAtMillis: context.startedAtMillis,
  deadlineAtMillis: context.deadlineAtMillis,
  intervalMillis: context.intervalMillis,
  settleMillis: context.settleMillis,
  timeoutMillis: context.timeoutMillis,
  observed,
})

const waitingContextOf = (
  context: PollingContext | WaitingContext,
  observed: WaitingContext['observed'],
  nextPollAtMillis: number,
): WaitingContext => ({
  ...pollingContextOf(context, observed),
  nextPollAtMillis,
})

const transitionOf = (
  outcome: SettleRemoteReadDecision,
  context: PollingContext | WaitingContext,
  completedAtMillis: number,
): RemoteDirective =>
  Match.value(outcome).pipe(
    Match.tagsExhaustive({
      ReadSettled: ({ observation }): RemoteDirective => Transition.to('Settled', { spans: observation.spans }),
      ReadAbsent: (): RemoteDirective =>
        Transition.to('Absent', {
          traceId: context.traceId,
          timeoutMillis: context.timeoutMillis,
        }),
      ReadUnfinished: ({ observation }): RemoteDirective =>
        Transition.to('Unfinished', {
          traceId: context.traceId,
          spanCount: observation.spans.length,
          settleMillis: context.settleMillis,
          timeoutMillis: context.timeoutMillis,
        }),
      ReadStillGrowing: ({ observation }): RemoteDirective =>
        Transition.to(
          'Waiting',
          waitingContextOf(
            context,
            observation,
            completedAtMillis + context.intervalMillis,
          ),
        ),
    }),
  )

interface PollRead {
  readonly context: PollingContext
  readonly value: ReadFact
}

const pollSettlementInput = (command: PollRead) =>
  Match.value(command.value).pipe(
    Match.tagsExhaustive({
      DeadlineElapsed: (fact) => ({
        observed: command.context.observed,
        read: [],
        elapsedMillis: command.context.deadlineAtMillis - command.context.startedAtMillis,
        settleMillis: command.context.settleMillis,
        timeoutMillis: command.context.timeoutMillis,
        deadlineElapsed: true,
        completedAtMillis: fact.completedAtMillis,
      }),
      Response: (fact) => ({
        observed: command.context.observed,
        read: fact.payload,
        elapsedMillis: fact.completedAtMillis - command.context.startedAtMillis,
        settleMillis: command.context.settleMillis,
        timeoutMillis: command.context.timeoutMillis,
        deadlineElapsed: false,
        completedAtMillis: fact.completedAtMillis,
      }),
    }),
  )

export const pollDirectiveOf = (command: PollRead): RemoteDirective => {
  const input = pollSettlementInput(command)
  const outcome = settlementOf(
    SettleRemoteRead.make({
      observed: input.observed,
      read: input.read,
      elapsedMillis: input.elapsedMillis,
      settleMillis: input.settleMillis,
      timeoutMillis: input.timeoutMillis,
      deadlineElapsed: input.deadlineElapsed,
    }),
  )
  return transitionOf(outcome, command.context, input.completedAtMillis)
}

export const deadlineDirectiveOf = (context: WaitingContext): RemoteDirective => {
  const outcome = settlementOf(
    SettleRemoteRead.make({
      observed: context.observed,
      read: [],
      elapsedMillis: context.deadlineAtMillis - context.startedAtMillis,
      settleMillis: context.settleMillis,
      timeoutMillis: context.timeoutMillis,
      deadlineElapsed: true,
    }),
  )
  return transitionOf(outcome, context, context.deadlineAtMillis)
}
