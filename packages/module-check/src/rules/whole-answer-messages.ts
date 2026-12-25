export const answerFix =
  'read every case with `Match.value(outcome)` closed by `Match.tagsExhaustive({ ... })` or `Match.exhaustive`, or let the whole outcome leave the operation'

export const fieldFix =
  'match every case with `Match.value(outcome)` closed by `Match.tagsExhaustive({ ... })` or `Match.exhaustive`, and read the field inside the case that needs it'

export const listFix =
  'go over each member with `for (const item of outcome)` or `outcome.map(...)`, and read every case of each member with `Match.value(item)` closed by `Match.tagsExhaustive({ ... })` or `Match.exhaustive`'

export const dropFix = (name: string): string =>
  `bind the outcome with \`const outcome = yield* Workflow.decide(${name}, command)\` and ${answerFix}`

export const forcedMessage = (name: string, what: string): { readonly found: string; readonly fix: string } => ({
  found: `answer of decision \`${name}\` is forced out by ${what}`,
  fix: answerFix,
})

export const droppedMessage = (name: string): { readonly found: string; readonly fix: string } => ({
  found: `answer of decision \`${name}\` is dropped`,
  fix: dropFix(name),
})

export const halfMessage = (name: string, found: string, fix = answerFix): {
  readonly found: string
  readonly fix: string
} => ({
  found: `decision \`${name}\` ${found}`,
  fix,
})

export const listMessage = (name: string, found: string): { readonly found: string; readonly fix: string } => ({
  found: `list outcome of decision \`${name}\` ${found}`,
  fix: listFix,
})

export const swallowedMessage = (
  name: string,
  tags: ReadonlySet<string> | null,
  what: string,
): { readonly found: string; readonly fix: string } => ({
  found: tags === null
    ? `errors of decision \`${name}\` are handled all at once by ${what}`
    : `errors ${
      [...tags].map((tag) => `\`${tag}\``).join(', ')
    } of decision \`${name}\` are handled without their names by ${what}`,
  fix: "let the decision's typed errors propagate, or handle each tag with `Effect.catchTag` or `Effect.catchTags`",
})
