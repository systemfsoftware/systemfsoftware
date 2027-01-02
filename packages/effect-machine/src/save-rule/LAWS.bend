# What the save rule promises, for every store, every number of workers and every order of steps.
#
# Drafted in Gemini asks 20270101T231606Z-bf287460 and 20270101T232423Z-47437aee. The checker refused the syntax of
# several drafts, and a rule that never saves passed others, so those are written again here from the same one-line
# meaning, never weaker: a save that must succeed is promised to, and the law about a store that shows only some rows
# speaks of both stores. PROOF.bend proves every law below.

import Base
import ./Core.bend as Core

# ---- What the counting words mean.

law caused_none:
  for id: String
  {Core.caused([], id) == 0n : Nat}

law caused_same:
  for +id: String
  for rest: List<&2, String>
  {Core.caused(id <> rest, id) == 1n+Core.caused(rest, id) : Nat}

law caused_other:
  for x: String
  for +id: String
  for +rest: List<&2, String>
  for h: {String.eq(x, id) == False{} : Bool}
  {Core.caused(x <> rest, id) == Core.caused(rest, id) : Nat}

law answered_counts_the_answers:
  for ids: List<&2, String>
  for turns: List<&2, Core.Turn>
  for id: String
  {Core.answered(Core.Held{ids, turns}, id) == Core.caused(ids, id) : Nat}

law waiting_none:
  for ids: List<&2, String>
  for id: String
  {Core.waiting(Core.Held{ids, []}, id) == 0n : Nat}

law waiting_same:
  for ids: List<&2, String>
  for +id: String
  for tries: Nat
  for rest: List<&2, Core.Turn>
  {Core.waiting(Core.Held{ids, Core.Turn{id, tries} <> rest}, id) == 1n+Core.waiting(Core.Held{[], rest}, id) : Nat}

law waiting_other:
  for ids: List<&2, String>
  for x: String
  for +id: String
  for tries: Nat
  for +rest: List<&2, Core.Turn>
  for h: {String.eq(x, id) == False{} : Bool}
  {Core.waiting(Core.Held{ids, Core.Turn{x, tries} <> rest}, id) == Core.waiting(Core.Held{[], rest}, id) : Nat}

law tries_none:
  for ids: List<&2, String>
  for id: String
  {Core.tries_of(Core.Held{ids, []}, id) == None{} : Maybe<&2, Nat>}

law tries_same:
  for ids: List<&2, String>
  for +id: String
  for +tries: Nat
  for rest: List<&2, Core.Turn>
  {Core.tries_of(Core.Held{ids, Core.Turn{id, tries} <> rest}, id) == Some{tries} : Maybe<&2, Nat>}

law tries_other:
  for ids: List<&2, String>
  for x: String
  for +id: String
  for tries: Nat
  for +rest: List<&2, Core.Turn>
  for h: {String.eq(x, id) == False{} : Bool}
  {Core.tries_of(Core.Held{ids, Core.Turn{x, tries} <> rest}, id) == Core.tries_of(Core.Held{[], rest}, id) : Maybe<&2, Nat>}

law unchanged_none:
  {Core.unchanged([]) == True{} : Bool}

law unchanged_each:
  for read: Nat
  for now: Nat
  for rest: List<&2, Core.Seen>
  {Core.unchanged(Core.Seen{read, now} <> rest) == Bool.and(Nat.is_eq(read, now), Core.unchanged(rest)) : Bool}

law new_none:
  for held: Core.Held
  for self: String
  for seen: List<&2, Core.Seen>
  {Core.all_new(held, Core.Batch{self, seen, []}) == True{} : Bool}

law new_each:
  for +held: Core.Held
  for +self: String
  for +seen: List<&2, Core.Seen>
  for +id: String
  for +rest: List<&2, String>
  {Core.all_new(held, Core.Batch{self, seen, id <> rest}) == Bool.and(Bool.and(Bool.and(Nat.is_eq(Core.answered(held, id), 0n), Nat.is_eq(Core.waiting(held, id), 0n)), Bool.and(Bool.not(String.eq(self, id)), Nat.is_eq(Core.caused(rest, id), 0n))), Core.all_new(held, Core.Batch{self, seen, rest})) : Bool}

law agree_none:
  for a: Core.Held
  for b: Core.Held
  {Core.agree([], a, b) == True{} : Bool}

law agree_each:
  for +id: String
  for rest: List<&2, String>
  for +a: Core.Held
  for +b: Core.Held
  {Core.agree(id <> rest, a, b) == Bool.and(Bool.and(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id))), Core.agree(rest, a, b)) : Bool}

law kept_saved:
  for held: Core.Held
  for +next: Core.Held
  {Core.kept(held, Core.Saved{next}) == next : Core.Held}

law kept_stale:
  for +held: Core.Held
  {Core.kept(held, Core.Stale{}) == held : Core.Held}

law kept_clash:
  for +held: Core.Held
  {Core.kept(held, Core.Clash{}) == held : Core.Held}

law after_settle:
  for +held: Core.Held
  for +batch: Core.Batch
  {Core.after(held, Core.Settle{batch}) == Core.kept(held, Core.settle(held, batch)) : Core.Held}

law after_take:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  {Core.after(held, Core.Take{id, seen, next}) == Core.kept(held, Core.take(held, id, seen, next)) : Core.Held}

law run_none:
  for +held: Core.Held
  {Core.run([], held) == held : Core.Held}

law run_each:
  for +step: Core.Step
  for +rest: List<&2, Core.Step>
  for +held: Core.Held
  {Core.run(step <> rest, held) == Core.run(rest, Core.after(held, step)) : Core.Held}

# ---- A save: which of the three it is.

# A command that already has its answer is never saved again.
law settle_answered_is_stale:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}
  {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Stale{} : Core.Outcome}

# A save decided on a record that has changed since is refused.
law settle_changed_is_stale:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for h: {Core.unchanged(seen) == False{} : Bool}
  {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Stale{} : Core.Outcome}

# A save that is not stale but causes an id in use, or one id twice, is refused by its own name.
law settle_used_id_is_clash:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for h1: {Core.answered(held, id) == 0n : Nat}
  for h2: {Core.unchanged(seen) == True{} : Bool}
  for h3: {Core.all_new(held, Core.Batch{id, seen, causes}) == False{} : Bool}
  {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Clash{} : Core.Outcome}

# Every other save succeeds.
law settle_saves:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for h1: {Core.answered(held, id) == 0n : Nat}
  for h2: {Core.unchanged(seen) == True{} : Bool}
  for h3: {Core.all_new(held, Core.Batch{id, seen, causes}) == True{} : Bool}
  exs next: Core.Held
  {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}

# ---- A save: what it changes, and that it changes nothing else.

law settle_adds_one_answer:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +any: String
  for h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  {Core.answered(next, any) == Nat.add(Core.caused([id], any), Core.answered(held, any)) : Nat}

law settle_ends_the_wait:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  {Core.waiting(next, id) == 0n : Nat}

law settle_makes_causes_wait:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +any: String
  for +h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  for +other: {String.eq(id, any) == False{} : Bool}
  {Core.waiting(next, any) == Nat.add(Core.caused(causes, any), Core.waiting(held, any)) : Nat}

law settle_causes_start_untried:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +any: String
  for +h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  for +is_caused: {Nat.is_lt(0n, Core.caused(causes, any)) == True{} : Bool}
  {Core.tries_of(next, any) == Some{0n} : Maybe<&2, Nat>}

law settle_keeps_other_tries:
  for +held: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +any: String
  for +h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  for +other: {String.eq(id, any) == False{} : Bool}
  for +not_caused: {Core.caused(causes, any) == 0n : Nat}
  {Core.tries_of(next, any) == Core.tries_of(held, any) : Maybe<&2, Nat>}

# ---- A try.

# A worker that saw another number of tries, or a command that does not wait, gets nothing.
law take_needs_the_seen_tries:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for h: {Core.tries_of(held, id) != Some{seen} : Maybe<&2, Nat>}
  {Core.take(held, id, seen, next) == Core.Stale{} : Core.Outcome}

law take_takes:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for h: {Core.tries_of(held, id) == Some{seen} : Maybe<&2, Nat>}
  exs now: Core.Held
  {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}

law take_keeps_the_new_tries:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for +now: Core.Held
  for +h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}
  {Core.tries_of(now, id) == Some{next} : Maybe<&2, Nat>}

law take_keeps_other_tries:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for +now: Core.Held
  for +any: String
  for +h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}
  for +other: {String.eq(id, any) == False{} : Bool}
  {Core.tries_of(now, any) == Core.tries_of(held, any) : Maybe<&2, Nat>}

law take_answers_nothing:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for +now: Core.Held
  for +any: String
  for +h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}
  {Core.answered(now, any) == Core.answered(held, any) : Nat}

law take_drops_nothing:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for +now: Core.Held
  for +any: String
  for +h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}
  {Core.waiting(now, any) == Core.waiting(held, any) : Nat}

# Of two workers that saw the same tries, one gets the turn.
law take_is_given_once:
  for +held: Core.Held
  for +id: String
  for +seen: Nat
  for +next: Nat
  for +now: Core.Held
  for +second: Nat
  for +h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}
  for moved: {next != seen : Nat}
  {Core.take(now, id, seen, second) == Core.Stale{} : Core.Outcome}

# ---- Any number of steps, in any order.

# An answer stays for ever, so a second save for it is always refused.
law answered_for_ever:
  for +held: Core.Held
  for +steps: List<&2, Core.Step>
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}
  {Core.settle(Core.run(steps, held), Core.Batch{id, seen, causes}) == Core.Stale{} : Core.Outcome}

# A command that waits is never lost: it still waits, or it has its answer.
law never_lost:
  for +held: Core.Held
  for +steps: List<&2, Core.Step>
  for +id: String
  for +h: {Nat.is_lt(0n, Nat.add(Core.answered(held, id), Core.waiting(held, id))) == True{} : Bool}
  {Nat.is_lt(0n, Nat.add(Core.answered(Core.run(steps, held), id), Core.waiting(Core.run(steps, held), id))) == True{} : Bool}

# No command waits twice, is answered twice, or waits after its answer.
law never_twice:
  for +steps: List<&2, Core.Step>
  for +id: String
  {Nat.is_le(Nat.add(Core.answered(Core.run(steps, Core.empty()), id), Core.waiting(Core.run(steps, Core.empty()), id)), 1n) == True{} : Bool}

# ---- A store that shows the rule only some of its rows.

# Two stores that agree on the saved id and on every caused id get the same one of the three outcomes.
law partial_view_stale:
  for +a: Core.Held
  for +b: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +same: {Core.agree(id <> causes, a, b) == True{} : Bool}
  for h: {Core.settle(a, Core.Batch{id, seen, causes}) == Core.Stale{} : Core.Outcome}
  {Core.settle(b, Core.Batch{id, seen, causes}) == Core.Stale{} : Core.Outcome}

law partial_view_clash:
  for +a: Core.Held
  for +b: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +same: {Core.agree(id <> causes, a, b) == True{} : Bool}
  for h: {Core.settle(a, Core.Batch{id, seen, causes}) == Core.Clash{} : Core.Outcome}
  {Core.settle(b, Core.Batch{id, seen, causes}) == Core.Clash{} : Core.Outcome}

law partial_view_saved:
  for +a: Core.Held
  for +b: Core.Held
  for +id: String
  for +seen: List<&2, Core.Seen>
  for +causes: List<&2, String>
  for +next: Core.Held
  for +same: {Core.agree(id <> causes, a, b) == True{} : Bool}
  for h: {Core.settle(a, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}
  exs other: Core.Held
  {Core.settle(b, Core.Batch{id, seen, causes}) == Core.Saved{other} : Core.Outcome}
