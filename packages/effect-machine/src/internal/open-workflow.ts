import { type PropertyOnly, PropertyOnlyTypeId, type PropertyProof } from '@systemfsoftware/testing-brand'

// No value has this type, so only a cast makes one. This package closed the function, so this file may open it.
const proof: PropertyProof = {} as never

/**
 * The decision function `Workflow.make` closed.
 *
 * @internal
 */
export const openWorkflow = <Run>(workflow: PropertyOnly<Run>): Run => workflow[PropertyOnlyTypeId](proof)
