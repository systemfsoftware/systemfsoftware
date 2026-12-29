import * as Schema from 'effect/Schema'

import { Defect } from '../Failure.js'

/** @internal */
export class MachineDefect extends Defect('MachineDefect', {
  cause: Schema.optional(Schema.Unknown),
}) {}
