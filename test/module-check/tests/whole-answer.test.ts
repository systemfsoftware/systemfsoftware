import { checkPackage, formatFinding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))

const results = new Map<string, ReturnType<typeof checkPackage>>()
const checked = (name: string): ReturnType<typeof checkPackage> => {
  const cached = results.get(name)
  if (cached !== undefined) return cached
  const result = checkPackage({ rootDir: fixture(name) })
  results.set(name, result)
  return result
}

interface ExpectedRefusal {
  readonly found: string
  readonly fix: string
}

const EXPECTED_REFUSALS: Readonly<Record<string, ExpectedRefusal>> = {
  'src/forced-result-get-or-throw.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Result.getOrThrow`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-option-get-or-else.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Option.getOrElse`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-effect-or-die.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Effect.orDie`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-effect-ignore.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Effect.ignore`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-run-sync.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Effect.runSync`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-effect-match.ts': {
    found: 'answer of decision `releaseStock` is forced out by `Effect.match`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-effect-exit.ts': {
    found: 'answer of decision `reserveStock` is forced out by `Effect.exit`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-assertion.ts': {
    found: 'answer of decision `reserveStock` is forced out by a type assertion',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-non-null.ts': {
    found: 'answer of decision `reserveStock` is forced out by a non-null assertion `!`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-outer-or-die.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orDie`',
    fix: 'Effect.catchTag',
  },
  'src/forced-outer-ignore.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.ignore`',
    fix: 'Effect.catchTag',
  },
  'src/half-dropped-yield.ts': {
    found: 'answer of decision `reserveStock` is dropped',
    fix: 'const outcome = yield* Workflow.decide(reserveStock, command)',
  },
  'src/half-dropped-const.ts': {
    found: 'answer of decision `reserveStock` is dropped',
    fix: 'const outcome = yield* Workflow.decide(reserveStock, command)',
  },
  'src/half-dropped-void.ts': {
    found: 'answer of decision `reserveStock` is dropped',
    fix: 'const outcome = yield* Workflow.decide(reserveStock, command)',
  },
  'src/half-if-tag.ts': {
    found: 'decision `reserveStock` has field `outcome._tag` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-ternary-tag.ts': {
    found: 'decision `reserveStock` has field `outcome._tag` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-predicate.ts': {
    found: 'decision `reserveStock` is tested by `Result.isSuccess`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-match-or-else.ts': {
    found: 'decision `reserveStock` is matched with `Match.orElse`, which leaves a case open',
    fix: 'Match.exhaustive',
  },
  'src/half-match-option.ts': {
    found: 'decision `reserveStock` is matched with `Match.option`, which leaves a case open',
    fix: 'Match.exhaustive',
  },
  'src/half-match-unclosed.ts': {
    found: 'decision `reserveStock` is matched with `Match.value` without closing every case',
    fix: 'Match.exhaustive',
  },
  'src/half-switch-default.ts': {
    found: 'decision `reserveStock` is read with a `switch`, which can leave a case out',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-switch-tag.ts': {
    found: 'decision `reserveStock` is read with a `switch`, which can leave a case out',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-is-tagged.ts': {
    found: 'decision `reserveStock` is tested by `Predicate.isTagged`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-is-tagged-curried.ts': {
    found: 'decision `reserveStock` is tested by `Predicate.isTagged`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-tag-logged.ts': {
    found: 'decision `reserveStock` has field `outcome._tag` read outside the match',
    fix: 'read the field inside the case that needs it',
  },
  'src/half-tagged-union.ts': {
    found: 'decision `moveStock` has field `outcome._tag` read outside the match',
    fix: 'read the field inside the case that needs it',
  },
  'src/half-field-access.ts': {
    found: 'decision `reserveStock` has field `outcome.quantity` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-destructured.ts': {
    found: 'decision `reserveStock` is destructured before its cases are matched',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-second-const.ts': {
    found: 'decision `reserveStock` has field `second.quantity` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-closure.ts': {
    found: 'decision `reserveStock` has field `outcome._tag` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-loop.ts': {
    found: 'decision `reserveStock` has field `outcome._tag` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-conditional.ts': {
    found: 'decision `reserveStock` has field `chosen.quantity` read outside the match',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-list-index.ts': {
    found: 'list outcome of decision `reserveLines` is read at one position (a computed position)',
    fix: 'for (const item of outcome)',
  },
  'src/half-list-length.ts': {
    found: 'list outcome of decision `reserveLines` is only checked for its length',
    fix: 'for (const item of outcome)',
  },
  'src/half-list-destructured.ts': {
    found: 'list outcome of decision `reserveLines` is destructured at one position',
    fix: 'for (const item of outcome)',
  },
  'src/half-list-match.ts': {
    found: 'list outcome of decision `reserveLines` is matched as one value',
    fix: 'for (const item of outcome)',
  },
  'src/half-second-of-two.ts': {
    found: 'answer of decision `reserveStock` is dropped',
    fix: 'const outcome = yield* Workflow.decide(reserveStock, command)',
  },
  'src/swallowed-after-named.ts': {
    found: 'errors `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catch`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-or-else-argument.ts': {
    found: 'errors `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catchTag`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-arrow-pipe.ts': {
    found: 'errors `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orDie`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-arrow-data-first.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orDie`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-flow.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.ignore`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-called-pipe.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orDie`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-tags-or-else.ts': {
    found: 'errors `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catchTags`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-self-form.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orDie`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-or-else-succeed.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.orElseSucceed`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-match.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.match`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-cause.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catchCause`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-result.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.result`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-exit.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.exit`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-option.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.option`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-if.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catchIf`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-sandbox.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.sandbox`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catch`',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-eager.ts': {
    found:
      'errors `StockMissing`, `StockLocked` of decision `releaseStock` are handled without their names by `Effect.catchEager`',
    fix: 'Effect.catchTag',
  },
}

it('accepts whole reads, bypassed shapes with nothing left to read and pure dispatch', () => {
  const result = checked('check-whole-answer-accepted')
  expect(result).toEqual({ ok: true, files: 28, findings: [] })
})

it('refuses forced, half-read and swallowed answers with the decision, what was found and the fix', () => {
  const result = checked('check-whole-answer-refused')
  expect(result.ok).toBe(false)
  expect(result.findings.every((finding) => finding.rule === 'whole-answer')).toBe(true)
  expect(result.files).toBe(55)
  expect(result.findings.map((finding) => finding.file).sort()).toEqual(Object.keys(EXPECTED_REFUSALS).sort())
  for (const finding of result.findings) {
    const expected = EXPECTED_REFUSALS[finding.file]
    expect(finding.found).toContain(expected?.found)
    expect(finding.fix).toContain(expected?.fix)
    expect(formatFinding(finding)).toMatch(/^src\/[\w-]+\.ts:\d+:\d+ \[whole-answer\] found: .+\. fix: .+\.$/)
  }
})

it('leaves the refused fixtures to this rule alone, so they pass when the rule is absent', () => {
  const result = checked('check-whole-answer-refused')
  expect(result.findings.filter((finding) => finding.rule !== 'whole-answer')).toEqual([])
})

it('refuses a handed-on call shape and a pipe before the yield through the decision-call rule', () => {
  const result = checked('check-whole-answer-bypass')
  expect(result.ok).toBe(false)
  expect(result.files).toBe(3)
  expect(result.findings.every((finding) => finding.rule === 'decision-call')).toBe(true)
})
