import * as Schema from 'effect/Schema'

import { Defect } from '../Failure.js'

/** @internal */
export class MachineDefect extends Defect('MachineDefect', {
  detail: Schema.String,
  cause: Schema.optional(Schema.Unknown),
}) {}
