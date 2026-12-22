import { Schema } from 'effect'

import { IncompleteObservationError } from './IncompleteObservationError.schema.js'
import { SpanRecord } from './TraceGraph.schema.js'
import { TransportObservationError } from './TransportObservationError.schema.js'

export const Spans = Schema.Array(SpanRecord)
const ObservedSpans = Schema.Struct({ spans: Spans, addedAtMillis: Schema.Finite })
export const Watch = Schema.Struct({ traceId: Schema.String, startedAt: Schema.Finite, observed: ObservedSpans })

export const Polling = Schema.TaggedStruct('Polling', { watch: Watch, elapsed: Schema.Finite })
export const Waiting = Schema.TaggedStruct('Waiting', { watch: Watch })
export const Settled = Schema.TaggedStruct('Settled', { spans: Spans })
export const Absent = Schema.TaggedStruct('Absent', {})
export const Unfinished = Schema.TaggedStruct('Unfinished', { spans: Spans })
export const Failed = Schema.TaggedStruct('Failed', {
  error: Schema.Union([IncompleteObservationError, TransportObservationError]),
})
export const Served = Schema.TaggedStruct('Served', { spans: Spans, at: Schema.Finite })
