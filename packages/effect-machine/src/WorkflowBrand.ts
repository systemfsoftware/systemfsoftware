export const WorkflowTypeId: unique symbol = Symbol('@systemfsoftware/effect-machine/Workflow')

/** What a decision was declared with, beside its function. */
export interface WorkflowSummary {
  readonly name: string
  readonly labels: object
}

/**
 * The brand sits on `decide` itself, so a copy with another function loses it.
 */
export interface WorkflowBrand {
  readonly decide: { readonly [WorkflowTypeId]: WorkflowSummary }
}
