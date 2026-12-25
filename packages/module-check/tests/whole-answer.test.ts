import { checkPackage, type Finding, formatFinding } from '@systemfsoftware/module-check'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const fixture = (name: string): string =>
  fileURLToPath(new URL(`./fixtures/workspace/packages/${name}`, import.meta.url))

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
    found: 'answer of decision `releaseStock` is forced out by `Effect.orDie`',
    fix: 'Match.tagsExhaustive',
  },
  'src/forced-outer-ignore.ts': {
    found: 'answer of decision `releaseStock` is forced out by `Effect.ignore`',
    fix: 'Match.tagsExhaustive',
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
    found: 'decision `reserveStock` is tested by one `_tag` outside an exhaustive `switch`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-ternary-tag.ts': {
    found: 'decision `reserveStock` is tested by one `_tag` outside an exhaustive `switch`',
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
    found: 'decision `reserveStock` is switched with a `default` case',
    fix: 'use a `switch` on `outcome._tag` with no `default`',
  },
  'src/half-field-access.ts': {
    found: 'decision `reserveStock` is read through `outcome.quantity` without matching its cases',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-destructured.ts': {
    found: 'decision `reserveStock` is destructured before its cases are matched',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-second-const.ts': {
    found: 'decision `reserveStock` is read through `second.quantity` without matching its cases',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-closure.ts': {
    found: 'decision `reserveStock` is tested by one `_tag` outside an exhaustive `switch`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-loop.ts': {
    found: 'decision `reserveStock` is tested by one `_tag` outside an exhaustive `switch`',
    fix: 'Match.tagsExhaustive',
  },
  'src/half-conditional.ts': {
    found: 'decision `reserveStock` is read through `chosen.quantity` without matching its cases',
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
  'src/swallowed-or-else-succeed.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.orElseSucceed`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-match.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.match`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-cause.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.catchCause`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-result.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.result`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-exit.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.exit`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-option.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.option`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-if.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.catchIf`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-sandbox.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.sandbox`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.catch`)',
    fix: 'Effect.catchTag',
  },
  'src/swallowed-catch-eager.ts': {
    found: 'a handler catches every error of decision `releaseStock` at once (`Effect.catchEager`)',
    fix: 'Effect.catchTag',
  },
}

it('accepts whole reads, bypassed shapes with nothing left to read and pure dispatch', () => {
  const result = checkPackage({ rootDir: fixture('check-whole-answer-accepted') })
  expect(result).toEqual({ ok: true, files: 26, findings: [] })
})

it('refuses forced, half-read and swallowed answers with the decision, what was found and the fix', () => {
  const result = checkPackage({ rootDir: fixture('check-whole-answer-refused') })
  expect(result.ok).toBe(false)
  expect(result.findings.every((finding) => finding.rule === 'whole-answer')).toBe(true)
  expect(result.files).toBe(42)
  const byFile = new Map<string, readonly Finding[]>()
  for (const finding of result.findings) {
    const list = byFile.get(finding.file) ?? []
    byFile.set(finding.file, [...list, finding])
  }
  expect([...byFile.keys()].sort()).toEqual(Object.keys(EXPECTED_REFUSALS).sort())
  for (const [file, expected] of Object.entries(EXPECTED_REFUSALS)) {
    const findings = byFile.get(file) ?? []
    const matching = findings.filter((finding) =>
      finding.rule === 'whole-answer' &&
      finding.found.includes(expected.found) &&
      finding.fix.includes(expected.fix)
    )
    expect(matching).toHaveLength(1)
    const finding = matching[0]
    if (finding === undefined) throw new Error(`no finding for ${file}`)
    const formatted = formatFinding(finding)
    expect(formatted).toMatch(
      new RegExp(`^${file.replaceAll('.', '\\.')}:\\d+:\\d+ \\[whole-answer\\] found: .+\\. fix: .+\\.$`),
    )
  }
})

it('leaves the refused fixtures to this rule alone, so they pass when the rule is absent', () => {
  const result = checkPackage({ rootDir: fixture('check-whole-answer-refused') })
  expect(result.findings.filter((finding) => finding.rule !== 'whole-answer')).toEqual([])
})

it('refuses a handed-on call shape and a pipe before the yield through the decision-call rule', () => {
  const result = checkPackage({ rootDir: fixture('check-whole-answer-bypass') })
  expect(result.ok).toBe(false)
  expect(result.files).toBe(3)
  expect(result.findings.every((finding) => finding.rule === 'decision-call')).toBe(true)
})
