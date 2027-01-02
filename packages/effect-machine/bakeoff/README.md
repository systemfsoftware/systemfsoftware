# A contest with Alchemy Domain

Two domains, a bank and order taking, are written twice: once with this package and once with [Alchemy Domain](https://www.npmjs.com/package/@alchemy.run/domain) 2.0.0-beta.88. `behaviour.md` says what both do. Bugs are then planted one at a time, the same bug on both sides, and we look at how early each library reports it:

1. **typing**: the type checker refuses the file;
2. **check**: a test run finds it, which is `Check.run` here and the prover and explorer there;
3. **never**: nothing reports it.

```bash
pnpm turbo run build --filter @systemfsoftware/effect-machine
node bakeoff/run.ts                    # our side now, Alchemy's recorded answers
node bakeoff/run.ts --opponent live    # both sides now; install alchemy-domain/ first
node bakeoff/run.ts --list practice    # the first list of bugs, which we have seen
```

## First contest: lost

`bugs.json` holds 38 bugs and the rules. It was committed before any of the library code it judges, and is never edited.

With the settings written before planting, this library caught 36 and **never caught B19 and O02**. The rules asked for none missed, so that contest is lost. It stays lost: both bugs are caught today, and a list we have already seen proves nothing.

- After the two misses we changed the search for B19 and a test shop for O02. The rules forbid that, so both changes were undone before the result was written down. The search was later improved for every domain, as ordinary work.
- 19 of the 28 bank bugs had been used to tune the search before the contest: B01 to B06, B08 to B10, B12, B16, B17, B19 to B21 and B25 to B28.
- Alchemy Domain found B06 and B08 too. Its run passes, but its report names each one as not proved, with the input that breaks it. We first read only whether the run passed.
- We counted O07 as found by Alchemy Domain when its report only said that the explorer could not read a line, which it also says about the domain without a bug. That does not count.

### The same list today, as practice

This is `--list practice` and **not a result**. Both sides have been improved since, with these bugs known. Nothing is missed, nothing is found later than Alchemy Domain finds it, and 10 bugs are refused while typing that Alchemy Domain finds in its check. Three more are refused while typing that it does not find.

It was 11 and four before both domains moved to `Machine.record`. An answer there names the state it goes to, so the planted edit for B09 and B19 names a wrong state too. That compiles, and the check finds it.

| bug | what was planted                                                                                                                                                    | effect-machine | Alchemy Domain |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------- |
| B01 | Withdrawing does not compare the amount with the balance.                                                                                                           | typing, 2 s    | check, 244 s   |
| B02 | A transfer's debit allows one cent more than the balance.                                                                                                           | check, 5 s     | check, 263 s   |
| B03 | The daily limit is compared with this withdrawal alone, not with the day's total.                                                                                   | check, 6 s     | check, 229 s   |
| B04 | The day's total is set to this withdrawal instead of added to, so the third withdrawal passes the limit.                                                            | check, 5 s     | check, 243 s   |
| B05 | A received settlement is subtracted from the balance.                                                                                                               | check, 5 s     | check, 228 s   |
| B06 | A transfer's debit does not check who asked for it.                                                                                                                 | typing, 2 s    | check, 266 s   |
| B07 | A customer may change the owner of an account they own.                                                                                                             | check, 3 s     | check, 254 s   |
| B08 | A transfer's debit ignores that the account is frozen.                                                                                                              | typing, 1 s    | check, 279 s   |
| B09 | Opening is refused only for an open account, so a closed one opens again.                                                                                           | check, 4 s     | check, 264 s   |
| B10 | An account closes with money still in it.                                                                                                                           | check, 6 s     | check, 255 s   |
| B11 | A credit that arrives before its destination account is opened is accepted, and the money is lost.                                                                  | check, 17 s    | never, 319 s   |
| B12 | The withdrawal event carries the amount asked for, and the stored balance falls by one cent less.                                                                   | check, 12 s    | check, 284 s   |
| B13 | The daily limit check is removed and its refusal stays declared.                                                                                                    | typing, 2 s    | check, 298 s   |
| B14 | Nothing reacts when money settles on a closed account.                                                                                                              | typing, 1 s    | check, 265 s   |
| B15 | A new command, unfreeze, is added without deciding about a closed account, and it turns a closed account into an open, empty one.                                   | typing, 3 s    | check, 319 s   |
| B16 | A credit that is refused is not refunded.                                                                                                                           | typing, 2 s    | never, 269 s   |
| B17 | A refund to an account closed in the meantime is dropped instead of recorded as stranded.                                                                           | typing, 1 s    | never, 288 s   |
| B18 | The refund is sent under a new id each time, so a repeated delivery refunds twice.                                                                                  | typing, 4 s    | never, 259 s   |
| B19 | Expiry also fails a transfer that was approved a moment before.                                                                                                     | check, 51 s    | never, 263 s   |
| B20 | Approval is asked above 10000 cents, so exactly 10000 goes through without it.                                                                                      | check, 14 s    | never, 279 s   |
| B21 | Nobody sets the deadline, so an unapproved transfer waits for ever.                                                                                                 | typing, 4 s    | check, 196 s   |
| B22 | Registration does not look at who holds the name, so two customers get one username.                                                                                | typing, 3 s    | check, 271 s   |
| B23 | Registration records the customer and forgets the claim.                                                                                                            | typing, 1 s    | check, 215 s   |
| B24 | Opening the main account treats already open as a failure, so a repeated delivery blocks the customer's later events.                                               | check, 8 s     | never, 211 s   |
| B25 | The credit is sent before the debit is known to have worked.                                                                                                        | check, 3 s     | check, 263 s   |
| B26 | A settlement on a frozen account records that the money was received, and the stored balance does not change.                                                       | check, 4 s     | check, 216 s   |
| B27 | A withdrawal of 73210 cents or more skips the daily limit, so every smaller amount behaves.                                                                         | check, 2 s     | check, 263 s   |
| B28 | A transfer's refund sets the day's total back to zero, so the limit is passed only after opening, depositing, withdrawing, a failed transfer and withdrawing again. | check, 22 s    | check, 261 s   |
| O01 | Pricing takes the order as it arrived, before validation.                                                                                                           | typing, 3 s    | typing, 2 s    |
| O02 | A product code with the right shape that does not exist is accepted.                                                                                                | check, 3 s     | check, 465 s   |
| O03 | A widget line of 1001 units is accepted.                                                                                                                            | check, 9 s     | check, 383 s   |
| O04 | A gizmo's weight is checked with the widget's range.                                                                                                                | check, 9 s     | check, 640 s   |
| O05 | The total leaves out the last line when there are three or more.                                                                                                    | check, 4 s     | never, 380 s   |
| O06 | A total above 10000.00 is accepted.                                                                                                                                 | check, 4 s     | never, 377 s   |
| O07 | A free order is billed.                                                                                                                                             | check, 18 s    | check, 235 s   |
| O08 | The acknowledgment is recorded when the letter was not sent.                                                                                                        | check, 20 s    | check, 224 s   |
| O09 | The billing event holds the shipping address.                                                                                                                       | check, 3 s     | check, 392 s   |
| O10 | A line that cannot be priced is priced at zero.                                                                                                                     | typing, 3 s    | check, 785 s   |

## Second contest

The bugs are in `unseen-bugs.json`. They were written by Kimi, a model of another company, in a new conversation whose one message was `author-prompt.md` followed by `behaviour.md`, after the library, both domains, every rule, the settings, the runner and those words were committed.

Before that commit both sides were tried on the first list and on 32 practice bugs that another model wrote. That showed rules that were missing on either side, and it is why the library has errors for each command.

### Rules

1. **The list.** 24 bugs, 16 in the bank and 8 in order taking, three of each kind: limits, permissions, order of events, races, lost or doubled work, missing cases, wrong amounts and outside answers.
2. **Both sides say the same.** Every promise in `behaviour.md` is checked on both sides, each in its own best form. Neither side gets a rule the other was not given.
3. **Nothing moves after the list exists.** Nobody changes the library, a domain, a rule or a setting for a bug. A wrongly planted bug is set aside and shown, not repaired after its result is known.
4. **A plant is the mistake itself.** It is the smallest edit that a developer could make by mistake, in the form each side is written in. When a bug says that something is not refused, the edit takes the refusal out. It does not leave a refusal in the code that can never happen.
5. **Somebody else reads the plants.** A reader who has not seen a result checks that each edit does on both sides what the bug says.
6. **Settings are the same for every bug.** Ours: 30,000 sequences from one seed. Alchemy Domain's: its defaults for the bank, and depth 1 with one record of each kind for order taking, where its defaults do not finish.
7. **Time.** Each run gets ten minutes, or three times what the same domain takes without a bug if that is longer.
   - Ours without an answer counts as never.
   - Alchemy Domain's without an answer is inconclusive. It is shown and not counted for either side.
8. **What counts as found.** Alchemy Domain finds a bug when a rule breaks in its run, or when its report names an input that breaks a rule, and the domain without the bug has no such line.
9. **False alarms.** Each domain without a bug must pass, on all three stores for ours.
10. **Edits that cannot be made.** When one side has no way to write a bug, it is shown and not counted for either side.

We win when we miss none, are later than Alchemy Domain on none, raise no false alarm, and refuse at least five bugs while typing that Alchemy Domain finds only in its check.

### How CI runs it

The first contest's rules asked for both sides in one job. Alchemy Domain's prover needs longer than a CI job has, so this contest changes that rule. Our side runs on every commit, on every bug. Alchemy Domain's full reports are committed in `alchemy-domain/answers/`, with a hash of its version, domains, rules, settings, planted edits and `judge.ts`, which says what counts as found. A change to any of these fails CI until its prover has run again. The result line says `opponent_source=cached_verified`, or `live_prover` when its prover ran in that job.

### Result: lost, by one bug

| what the rules ask for                                                                           | needed | got   |
| ------------------------------------------------------------------------------------------------ | ------ | ----- |
| bugs we miss                                                                                     | 0      | 0     |
| bugs we report later than Alchemy Domain                                                         | 0      | 0     |
| false alarms                                                                                     | 0      | 0     |
| bugs that do not compile here and that Alchemy Domain finds in its check (N03, N10, N15 and N18) | 5      | **4** |

There was one run, after the list and the planted edits were committed. Eighteen of the 24 bugs count.

After it, both domains moved to `Machine.record`, which runs on XState, and our planted edits were written again in that form. The list run again gives the same counts. The table below is the run that counts.

- Alchemy Domain's check passed four bugs that this package reported: N02, N11, N12 and N22. It gave no answer in time for three more: N17, N20 and N24.
- Thirteen of our eighteen were found by playing commands, not by the types.

| bug | what was planted                                                         | effect-machine    | Alchemy Domain      |
| --- | ------------------------------------------------------------------------ | ----------------- | ------------------- |
| N01 | Daily limit is checked per withdrawal instead of against the day's total | check, 3 s        | check, 200 s        |
| N02 | Transfer threshold excludes exactly 10000 cents from approval            | check, 12 s       | never, 195 s        |
| N03 | A customer can freeze an account they do not own                         | typing, 1 s       | check, 191 s        |
| N04 | Owner is allowed to perform Change owner                                 | check, 2 s        | check, 195 s        |
| N05 | Destination is credited before the source debit is attempted             | check, 2 s        | check, 221 s        |
| N06 | Approval does not check the 24-hour deadline before clearing             | cannot be written | cannot be written   |
| N07 | Concurrent withdrawals both pass the balance check before either debits  | cannot be written | cannot be written   |
| N08 | Username availability check races so two customers claim one name        | cannot be written | cannot be written   |
| N09 | Destination-credit event handler is not idempotent                       | cannot be written | typing, 1 s         |
| N10 | Late settlement is recorded but its repayment is never sent              | typing, 2 s       | check, 158 s        |
| N11 | No branch handles a destination that closed before clearing              | typing, 1 s       | never, 166 s        |
| N12 | Settlement on a closed account is handled like an ordinary deposit       | check, 2 s        | never, 153 s        |
| N13 | Transfer credit converts cents into whole units                          | check, 2 s        | check, 165 s        |
| N14 | Withdrawal event gets the new balance in its amount field                | check, 2 s        | check, 215 s        |
| N15 | Refund id returned by the payment service is ignored                     | typing, 1 s       | check, 347 s        |
| N16 | All refund answers are written into one shared account slot              | cannot be written | cannot be written   |
| N17 | Widget quantity upper bound is not enforced                              | check, 1 s        | inconclusive, 666 s |
| N18 | Order continues to pricing after validation finds an unknown product     | typing, 2 s       | check, 559 s        |
| N19 | Placed order is recorded before pricing finishes                         | cannot be written | typing, 1 s         |
| N20 | Concurrent product price answers share one unkeyed price slot            | check, 15 s       | inconclusive, 658 s |
| N21 | Loop building recorded lines overwrites instead of appending             | check, 20 s       | check, 460 s        |
| N22 | Order with no lines is treated as invalid                                | check, 6 s        | never, 519 s        |
| N23 | Line cost adds price once instead of multiplying by quantity             | check, 7 s        | check, 490 s        |
| N24 | Zero price answer is mistaken for a missing price                        | check, 12 s       | inconclusive, 665 s |

Six bugs count for nobody. This was decided before the run, and not by us.

- **N06 is a hole in both of our domains.** An approval that overtakes a late 24-hour timer still goes through, which `behaviour.md` forbids. Neither side's rules said so, so neither check named it.
- N07 and N08 describe a race. In both libraries a command is decided on the saved state and saved in one step, so the race cannot be written.
- N09 and N19 cannot be written on our side, and N16 on neither.

The author of the list also read the planted edits on both sides before the run. N12 was planted again because of that reading. N05 is planted less exactly on our side: both commands go out together, where Alchemy Domain's side sends one after the other.

## What a win would not say

- Alchemy Domain's solver proves a record's rules for every state and input it can model. Our check searches and proves nothing.
- It proves rules about one record. Its step rules see only steps that record an event, and its rules cannot see a refusal or the time of an event. Some promises are therefore checked there by its explorer, or are not checkable.
- Two domains and 24 bugs are a small sample, and we wrote both domains.

## Where the code comes from

`alchemy-domain/bank` is a changed copy of `examples/cloudflare-domain/packages/domain` from [alchemy-run/alchemy](https://github.com/alchemy-run/alchemy), under the Apache License 2.0 in `alchemy-domain/LICENSE`. We changed these things:

- removed what `behaviour.md` does not have: views, projections, streams, rewrites, erasing a customer, addresses, contact details, the ledger and the fraud check;
- added a settlement record, so that the refund id the payment service gives is kept;
- added a rule for each promise in `behaviour.md` that its example did not state;
- formatted it like the rest of this repository.

`alchemy-domain/order-taking` is ours. It follows the order-taking example of Scott Wlaschin's _Domain Modeling Made Functional_.
