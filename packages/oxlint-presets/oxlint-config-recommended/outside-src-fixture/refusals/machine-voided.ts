import { Machine } from '@systemfsoftware/effect-machine'
import { Schema } from 'effect'

const Ready = Schema.TaggedStruct('Ready', {})
const Done = Schema.TaggedStruct('Done', {})

const machine = Machine.make({
  outcomes: [Done],
  start: () => Ready.make({}),
  states: {},
})
void machine
