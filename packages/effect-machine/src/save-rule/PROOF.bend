# Proves every law of LAWS.bend.

import Base
import ./Core.bend as Core
import ./LAWS.bend as Laws
import ./Text.bend as Text

# ---- Small facts about Bool, Nat and String.

def and_l(a: Bool, b: Bool, e: {Bool.and(a, b) == True{} : Bool}) -> {a == True{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      e

def and_r(a: Bool, b: Bool, e: {Bool.and(a, b) == True{} : Bool}) -> {b == True{} : Bool}:
  match a:
    case True{}:
      e
    case False{}:
      Empty.absurd({b == True{} : Bool}, Text.no0(e))

def not_true(a: Bool, e: {Bool.not(a) == True{} : Bool}) -> {a == False{} : Bool}:
  match a:
    case True{}:
      Equal.sym(Bool, False{}, True{}, e)
    case False{}:
      {==}

def nat_refl(n: Nat) -> {Nat.is_eq(n, n) == True{} : Bool}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      nat_refl(p)

def nat_sound(a: Nat, b: Nat, e: {Nat.is_eq(a, b) == True{} : Bool}) -> {a == b : Nat}:
  match a b:
    case 0n 0n:
      {==}
    case 0n 1n+q:
      Empty.absurd({0n == 1n+q : Nat}, Text.no0(e))
    case 1n+p 0n:
      Empty.absurd({1n+p == 0n : Nat}, Text.no0(e))
    case 1n++p 1n++q:
      %nat_sound(p, q, e) : {1n+p == 1n+_ : Nat}
      {==}

def add_zero(n: Nat) -> {Nat.add(n, 0n) == n : Nat}:
  match n:
    case 0n:
      {==}
    case 1n++p:
      %Equal.sym(Nat, Nat.add(p, 0n), p, add_zero(p)) : {1n+_ == 1n+p : Nat}
      {==}

def add_more(a: Nat, +b: Nat) -> {Nat.add(a, 1n+b) == 1n+Nat.add(a, b) : Nat}:
  match a:
    case 0n:
      {==}
    case 1n++p:
      %Equal.sym(Nat, Nat.add(p, 1n+b), 1n+Nat.add(p, b), add_more(p, b)) : {1n+_ == 1n+1n+Nat.add(p, b) : Nat}
      {==}

# A positive number is not zero.
def positive(n: Nat, e: {Nat.is_lt(0n, n) == True{} : Bool}) -> {Nat.is_eq(n, 0n) == False{} : Bool}:
  match n:
    case 0n:
      Empty.absurd({Nat.is_eq(0n, 0n) == False{} : Bool}, Text.no0(e))
    case 1n+p:
      {==}

def more_or_zero(b: Bool, n: Nat) -> {Core.one_more(b, n) == Nat.add(Core.one_more(b, 0n), n) : Nat}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

def add_more_if(b: Bool, +a: Nat, +c: Nat) -> {Core.one_more(b, Nat.add(a, c)) == Nat.add(Core.one_more(b, a), c) : Nat}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

# Two texts that are both the same as a third cannot differ from each other.
def apart(+x: String, +a: String, +b: String, +h: {String.eq(a, b) == False{} : Bool}, e: {String.eq(x, a) == True{} : Bool}) ->
  {String.eq(x, b) == False{} : Bool}:
  %Equal.sym(String, x, a, Text.eq_sound(x, a, e)) : {String.eq(_, b) == False{} : Bool}
  h

# ---- What the counting words mean.

def Laws.caused_none(id):
  {==}

def Laws.caused_same(id, rest):
  %Equal.sym(Bool, String.eq(id, id), True{}, Text.eq_refl(id)) :
    {Core.one_more(_, Core.caused(rest, id)) == 1n+Core.caused(rest, id) : Nat}
  {==}

def Laws.caused_other(x, id, rest, h):
  %Equal.sym(Bool, String.eq(x, id), False{}, h) :
    {Core.one_more(_, Core.caused(rest, id)) == Core.caused(rest, id) : Nat}
  {==}

def Laws.answered_counts_the_answers(ids, turns, id):
  {==}

def Laws.waiting_none(ids, id):
  {==}

def Laws.waiting_same(ids, id, tries, rest):
  %Equal.sym(Bool, String.eq(id, id), True{}, Text.eq_refl(id)) :
    {Core.one_more(_, Core.turns_of(rest, id)) == 1n+Core.turns_of(rest, id) : Nat}
  {==}

def Laws.waiting_other(ids, x, id, tries, rest, h):
  %Equal.sym(Bool, String.eq(x, id), False{}, h) :
    {Core.one_more(_, Core.turns_of(rest, id)) == Core.turns_of(rest, id) : Nat}
  {==}

def Laws.tries_none(ids, id):
  {==}

def Laws.tries_same(ids, id, tries, rest):
  %Equal.sym(Bool, String.eq(id, id), True{}, Text.eq_refl(id)) :
    {Core.tries_if(_, tries, Core.find(rest, id)) == Some{tries} : Maybe<&2, Nat>}
  {==}

def Laws.tries_other(ids, x, id, tries, rest, h):
  %Equal.sym(Bool, String.eq(x, id), False{}, h) :
    {Core.tries_if(_, tries, Core.find(rest, id)) == Core.find(rest, id) : Maybe<&2, Nat>}
  {==}

def Laws.unchanged_none():
  {==}

def Laws.unchanged_each(read, now, rest):
  {==}

def Laws.new_none(held, self, seen):
  {==}

def Laws.new_each(held, self, seen, id, rest):
  {==}

def Laws.agree_none(a, b):
  {==}

def Laws.agree_each(id, rest, a, b):
  {==}

def Laws.kept_saved(held, next):
  {==}

def Laws.kept_stale(held):
  {==}

def Laws.kept_clash(held):
  {==}

def Laws.after_settle(held, batch):
  {==}

def Laws.after_take(held, id, seen, next):
  {==}

def Laws.run_none(held):
  {==}

def Laws.run_each(step, rest, held):
  {==}

# ---- A save: which of the three it is.

def Laws.settle_answered_is_stale(held, id, seen, causes, h):
  %Equal.sym(Bool, Nat.is_eq(Core.answered(held, id), 0n), False{}, positive(Core.answered(held, id), h)) :
    {Core.outcome_if(Bool.and(_, Core.unchanged(seen)), Core.are_new(causes, held, id), Core.settled(held, id, causes)) == Core.Stale{} : Core.Outcome}
  {==}

def and_false(a: Bool) -> {Bool.and(a, False{}) == False{} : Bool}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

def Laws.settle_changed_is_stale(held, id, seen, causes, h):
  %Equal.sym(Bool, Core.unchanged(seen), False{}, h) :
    {Core.outcome_if(Bool.and(Nat.is_eq(Core.answered(held, id), 0n), _), Core.are_new(causes, held, id), Core.settled(held, id, causes)) == Core.Stale{} : Core.Outcome}
  %Equal.sym(Bool, Bool.and(Nat.is_eq(Core.answered(held, id), 0n), False{}), False{}, and_false(Nat.is_eq(Core.answered(held, id), 0n))) :
    {Core.outcome_if(_, Core.are_new(causes, held, id), Core.settled(held, id, causes)) == Core.Stale{} : Core.Outcome}
  {==}

# What is saved, once the three questions are answered.
def decided(+held: Core.Held, +id: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, -new: Bool,
  h1: {Core.answered(held, id) == 0n : Nat}, h2: {Core.unchanged(seen) == True{} : Bool},
  h3: {Core.are_new(causes, held, id) == new : Bool}) ->
  {Core.settle(held, Core.Batch{id, seen, causes}) == Core.outcome_if(True{}, new, Core.settled(held, id, causes)) : Core.Outcome}:
  %h3 : {Core.settle(held, Core.Batch{id, seen, causes}) == Core.outcome_if(True{}, _, Core.settled(held, id, causes)) : Core.Outcome}
  %Equal.sym(Nat, Core.answered(held, id), 0n, h1) :
    {Core.outcome_if(Bool.and(Nat.is_eq(_, 0n), Core.unchanged(seen)), Core.are_new(causes, held, id), Core.settled(held, id, causes)) == Core.outcome_if(True{}, Core.are_new(causes, held, id), Core.settled(held, id, causes)) : Core.Outcome}
  %Equal.sym(Bool, Core.unchanged(seen), True{}, h2) :
    {Core.outcome_if(_, Core.are_new(causes, held, id), Core.settled(held, id, causes)) == Core.outcome_if(True{}, Core.are_new(causes, held, id), Core.settled(held, id, causes)) : Core.Outcome}
  {==}

def Laws.settle_used_id_is_clash(held, id, seen, causes, h1, h2, h3):
  decided(held, id, seen, causes, False{}, h1, h2, h3)

def Laws.settle_saves(held, id, seen, causes, h1, h2, h3):
  (Core.settled(held, id, causes), decided(held, id, seen, causes, True{}, h1, h2, h3))

# ---- Reading back what a save must have been.

def is_saved(o: Core.Outcome) -> Type:
  match o:
    case Core.Saved{_}:
      Unit
    case Core.Stale{}:
      Empty
    case Core.Clash{}:
      Empty

def is_stale(o: Core.Outcome) -> Type:
  match o:
    case Core.Saved{_}:
      Empty
    case Core.Stale{}:
      Unit
    case Core.Clash{}:
      Empty

def stale_not_saved(-k: Core.Held, e: {Core.Stale{} == Core.Saved{k} : Core.Outcome}) -> Empty:
  %Equal.sym(Core.Outcome, Core.Stale{}, Core.Saved{k}, e) : is_saved(_)
  Unit{}

def clash_not_saved(-k: Core.Held, e: {Core.Clash{} == Core.Saved{k} : Core.Outcome}) -> Empty:
  %Equal.sym(Core.Outcome, Core.Clash{}, Core.Saved{k}, e) : is_saved(_)
  Unit{}

def stale_not_clash(e: {Core.Clash{} == Core.Stale{} : Core.Outcome}) -> Empty:
  %Equal.sym(Core.Outcome, Core.Clash{}, Core.Stale{}, e) : is_stale(_)
  Unit{}

def rows(o: Core.Outcome) -> Core.Held:
  Core.kept(Core.empty(), o)

def saved_rows(c: Bool, n: Bool, +a: Core.Held, +k: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Saved{k} : Core.Outcome}) -> {a == k : Core.Held}:
  match c n:
    case False{} _:
      Empty.absurd({a == k : Core.Held}, stale_not_saved(k, e))
    case True{} False{}:
      Empty.absurd({a == k : Core.Held}, clash_not_saved(k, e))
    case True{} True{}:
      Equal.cong(Core.Outcome, Core.Held, rows, Core.Saved{a}, Core.Saved{k}, e)

def saved_current(c: Bool, n: Bool, -a: Core.Held, -k: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Saved{k} : Core.Outcome}) -> {c == True{} : Bool}:
  match c n:
    case False{} _:
      Empty.absurd({False{} == True{} : Bool}, stale_not_saved(k, e))
    case True{} _:
      {==}

def saved_new(c: Bool, n: Bool, -a: Core.Held, -k: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Saved{k} : Core.Outcome}) -> {n == True{} : Bool}:
  match c n:
    case False{} False{}:
      Empty.absurd({False{} == True{} : Bool}, stale_not_saved(k, e))
    case _ True{}:
      {==}
    case True{} False{}:
      Empty.absurd({False{} == True{} : Bool}, clash_not_saved(k, e))

def current(held: Core.Held, id: String, seen: List<&2, Core.Seen>) -> Bool:
  Bool.and(Nat.is_eq(Core.answered(held, id), 0n), Core.unchanged(seen))

def rows_of(+held: Core.Held, +id: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held,
  h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}) -> {Core.settled(held, id, causes) == next : Core.Held}:
  saved_rows(current(held, id, seen), Core.are_new(causes, held, id), Core.settled(held, id, causes), next, h)

def new_of(+held: Core.Held, +id: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held,
  h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}) -> {Core.are_new(causes, held, id) == True{} : Bool}:
  saved_new(current(held, id, seen), Core.are_new(causes, held, id), Core.settled(held, id, causes), next, h)

def first_of(+held: Core.Held, +id: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held,
  h: {Core.settle(held, Core.Batch{id, seen, causes}) == Core.Saved{next} : Core.Outcome}) -> {Core.answered(held, id) == 0n : Nat}:
  nat_sound(Core.answered(held, id), 0n,
    and_l(Nat.is_eq(Core.answered(held, id), 0n), Core.unchanged(seen),
      saved_current(current(held, id, seen), Core.are_new(causes, held, id), Core.settled(held, id, causes), next, h)))

# ---- What the lists of a save hold.

def waiting_with_causes(causes: List<&2, String>, +turns: List<&2, Core.Turn>, +any: String) ->
  {Core.turns_of(Core.with_causes(causes, turns), any) == Nat.add(Core.caused(causes, any), Core.turns_of(turns, any)) : Nat}:
  match causes:
    case []:
      {==}
    case +x <> +rest:
      %Equal.sym(Nat, Core.turns_of(Core.with_causes(rest, turns), any), Nat.add(Core.caused(rest, any), Core.turns_of(turns, any)), waiting_with_causes(rest, turns, any)) :
        {Core.one_more(String.eq(x, any), _) == Nat.add(Core.one_more(String.eq(x, any), Core.caused(rest, any)), Core.turns_of(turns, any)) : Nat}
      add_more_if(String.eq(x, any), Core.caused(rest, any), Core.turns_of(turns, any))

def without_same(same: Bool, +x: String, +tries: Nat, +rest: List<&2, Core.Turn>, +id: String,
  +e: {String.eq(x, id) == same : Bool}, ih: {Core.turns_of(Core.without(rest, id), id) == 0n : Nat}) ->
  {Core.turns_of(Core.without_if(same, Core.Turn{x, tries}, Core.without(rest, id)), id) == 0n : Nat}:
  match same:
    case True{}:
      ih
    case False{}:
      %Equal.sym(Bool, String.eq(x, id), False{}, e) : {Core.one_more(_, Core.turns_of(Core.without(rest, id), id)) == 0n : Nat}
      ih

def without_ends(turns: List<&2, Core.Turn>, +id: String) -> {Core.turns_of(Core.without(turns, id), id) == 0n : Nat}:
  match turns:
    case []:
      {==}
    case Core.Turn{+x, +tries} <> +rest:
      without_same(String.eq(x, id), x, tries, rest, id, {==}, without_ends(rest, id))

def without_step(same: Bool, +x: String, +tries: Nat, +rest: List<&2, Core.Turn>, +id: String, +any: String,
  +other: {String.eq(id, any) == False{} : Bool}, +e: {String.eq(x, id) == same : Bool},
  ih: {Core.turns_of(Core.without(rest, id), any) == Core.turns_of(rest, any) : Nat}) ->
  {Core.turns_of(Core.without_if(same, Core.Turn{x, tries}, Core.without(rest, id)), any) == Core.one_more(String.eq(x, any), Core.turns_of(rest, any)) : Nat}:
  match same:
    case True{}:
      %Equal.sym(Bool, String.eq(x, any), False{}, apart(x, id, any, other, e)) :
        {Core.turns_of(Core.without(rest, id), any) == Core.one_more(_, Core.turns_of(rest, any)) : Nat}
      ih
    case False{}:
      %Equal.sym(Nat, Core.turns_of(Core.without(rest, id), any), Core.turns_of(rest, any), ih) :
        {Core.one_more(String.eq(x, any), _) == Core.one_more(String.eq(x, any), Core.turns_of(rest, any)) : Nat}
      {==}

def without_keeps(turns: List<&2, Core.Turn>, +id: String, +any: String, +other: {String.eq(id, any) == False{} : Bool}) ->
  {Core.turns_of(Core.without(turns, id), any) == Core.turns_of(turns, any) : Nat}:
  match turns:
    case []:
      {==}
    case Core.Turn{+x, +tries} <> +rest:
      without_step(String.eq(x, id), x, tries, rest, id, any, other, {==}, without_keeps(rest, id, any, other))

def without_tries_step(same: Bool, +x: String, +tries: Nat, +rest: List<&2, Core.Turn>, +id: String, +any: String,
  +other: {String.eq(id, any) == False{} : Bool}, +e: {String.eq(x, id) == same : Bool},
  ih: {Core.find(Core.without(rest, id), any) == Core.find(rest, any) : Maybe<&2, Nat>}) ->
  {Core.find(Core.without_if(same, Core.Turn{x, tries}, Core.without(rest, id)), any) == Core.tries_if(String.eq(x, any), tries, Core.find(rest, any)) : Maybe<&2, Nat>}:
  match same:
    case True{}:
      %Equal.sym(Bool, String.eq(x, any), False{}, apart(x, id, any, other, e)) :
        {Core.find(Core.without(rest, id), any) == Core.tries_if(_, tries, Core.find(rest, any)) : Maybe<&2, Nat>}
      ih
    case False{}:
      %Equal.sym(Maybe<&2, Nat>, Core.find(Core.without(rest, id), any), Core.find(rest, any), ih) :
        {Core.tries_if(String.eq(x, any), tries, _) == Core.tries_if(String.eq(x, any), tries, Core.find(rest, any)) : Maybe<&2, Nat>}
      {==}

def without_keeps_tries(turns: List<&2, Core.Turn>, +id: String, +any: String, +other: {String.eq(id, any) == False{} : Bool}) ->
  {Core.find(Core.without(turns, id), any) == Core.find(turns, any) : Maybe<&2, Nat>}:
  match turns:
    case []:
      {==}
    case Core.Turn{+x, +tries} <> +rest:
      without_tries_step(String.eq(x, id), x, tries, rest, id, any, other, {==}, without_keeps_tries(rest, id, any, other))

# ---- What a new id is not.

def new_head(+held: Core.Held, +self: String, +id: String, +rest: List<&2, String>,
  e: {Core.are_new(id <> rest, held, self) == True{} : Bool}) -> {Core.is_new(held, self, id, rest) == True{} : Bool}:
  and_l(Core.is_new(held, self, id, rest), Core.are_new(rest, held, self), e)

def new_tail(+held: Core.Held, +self: String, +id: String, +rest: List<&2, String>,
  e: {Core.are_new(id <> rest, held, self) == True{} : Bool}) -> {Core.are_new(rest, held, self) == True{} : Bool}:
  and_r(Core.is_new(held, self, id, rest), Core.are_new(rest, held, self), e)

def unused(+held: Core.Held, +id: String) -> Bool:
  Bool.and(Nat.is_eq(Core.answered(held, id), 0n), Nat.is_eq(Core.waiting(held, id), 0n))

def alone(+self: String, +id: String, others: List<&2, String>) -> Bool:
  Bool.and(Bool.not(String.eq(self, id)), Nat.is_eq(Core.caused(others, id), 0n))

def moved_to(+a: String, +b: String, e: {b == a : String}, h: {String.eq(a, b) == False{} : Bool}) -> {String.eq(a, a) == False{} : Bool}:
  %e : {String.eq(a, _) == False{} : Bool}
  h

def swap_eq(same: Bool, +a: String, +b: String, +e: {String.eq(b, a) == same : Bool}, h: {String.eq(a, b) == False{} : Bool}) -> {same == False{} : Bool}:
  match same:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({True{} == False{} : Bool},
        Text.no(Equal.trans(Bool, True{}, String.eq(a, a), False{},
          Equal.sym(Bool, String.eq(a, a), True{}, Text.eq_refl(a)),
          moved_to(a, b, Text.eq_sound(b, a, e), h))))

def never_self(causes: List<&2, String>, +held: Core.Held, +self: String, +e: {Core.are_new(causes, held, self) == True{} : Bool}) ->
  {Core.caused(causes, self) == 0n : Nat}:
  match causes:
    case []:
      {==}
    case +id <> +rest:
      %Equal.sym(Bool, String.eq(id, self), False{},
        swap_eq(String.eq(id, self), self, id, {==},
          not_true(String.eq(self, id),
            and_l(Bool.not(String.eq(self, id)), Nat.is_eq(Core.caused(rest, id), 0n),
              and_r(unused(held, id), alone(self, id, rest), new_head(held, self, id, rest, e)))))) :
        {Core.one_more(_, Core.caused(rest, self)) == 0n : Nat}
      never_self(rest, held, self, new_tail(held, self, id, rest, e))

# ---- A save: what it changes.

def answers_grow(held: Core.Held, +id: String, +causes: List<&2, String>, +any: String) ->
  {Core.answered(Core.settled(held, id, causes), any) == Nat.add(Core.caused([id], any), Core.answered(held, any)) : Nat}:
  match held:
    case Core.Held{+ids, +turns}:
      more_or_zero(String.eq(id, any), Core.caused(ids, any))

def Laws.settle_adds_one_answer(held, id, seen, causes, next, any, h):
  %rows_of(held, id, seen, causes, next, h) : {Core.answered(_, any) == Nat.add(Core.caused([id], any), Core.answered(held, any)) : Nat}
  answers_grow(held, id, causes, any)

def waits_after(held: Core.Held, +id: String, +causes: List<&2, String>, +any: String, +other: {String.eq(id, any) == False{} : Bool}) ->
  {Core.waiting(Core.settled(held, id, causes), any) == Nat.add(Core.caused(causes, any), Core.waiting(held, any)) : Nat}:
  match held:
    case Core.Held{+ids, +turns}:
      %without_keeps(turns, id, any, other) : {Core.turns_of(Core.with_causes(causes, Core.without(turns, id)), any) == Nat.add(Core.caused(causes, any), _) : Nat}
      waiting_with_causes(causes, Core.without(turns, id), any)

def no_wait_after(held: Core.Held, +id: String, +causes: List<&2, String>, +e: {Core.caused(causes, id) == 0n : Nat}) ->
  {Core.waiting(Core.settled(held, id, causes), id) == 0n : Nat}:
  match held:
    case Core.Held{+ids, +turns}:
      %Equal.sym(Nat, Core.turns_of(Core.with_causes(causes, Core.without(turns, id)), id), Nat.add(Core.caused(causes, id), Core.turns_of(Core.without(turns, id), id)), waiting_with_causes(causes, Core.without(turns, id), id)) :
        {_ == 0n : Nat}
      %Equal.sym(Nat, Core.caused(causes, id), 0n, e) : {Nat.add(_, Core.turns_of(Core.without(turns, id), id)) == 0n : Nat}
      without_ends(turns, id)

def Laws.settle_ends_the_wait(held, id, seen, causes, next, h):
  %rows_of(held, id, seen, causes, next, h) : {Core.waiting(_, id) == 0n : Nat}
  no_wait_after(held, id, causes, never_self(causes, held, id, new_of(held, id, seen, causes, next, h)))

def Laws.settle_makes_causes_wait(held, id, seen, causes, next, any, h, other):
  %rows_of(held, id, seen, causes, next, h) : {Core.waiting(_, any) == Nat.add(Core.caused(causes, any), Core.waiting(held, any)) : Nat}
  waits_after(held, id, causes, any, other)

def start_step(same: Bool, n: Nat, e: {Nat.is_lt(0n, Core.one_more(same, n)) == True{} : Bool}, +found: Maybe<&2, Nat>,
  ih: {Nat.is_lt(0n, n) == True{} : Bool} -> {found == Some{0n} : Maybe<&2, Nat>}) -> {Core.tries_if(same, 0n, found) == Some{0n} : Maybe<&2, Nat>}:
  match same:
    case True{}:
      {==}
    case False{}:
      ih(e)

def start_untried(causes: List<&2, String>, +turns: List<&2, Core.Turn>, +any: String, +e: {Nat.is_lt(0n, Core.caused(causes, any)) == True{} : Bool}) ->
  {Core.find(Core.with_causes(causes, turns), any) == Some{0n} : Maybe<&2, Nat>}:
  match causes:
    case []:
      Empty.absurd({Core.find(turns, any) == Some{0n} : Maybe<&2, Nat>}, Text.no0(e))
    case +x <> +rest:
      start_step(String.eq(x, any), Core.caused(rest, any), e, Core.find(Core.with_causes(rest, turns), any), p => start_untried(rest, turns, any, p))

def untried_after(held: Core.Held, +id: String, +causes: List<&2, String>, +any: String, +e: {Nat.is_lt(0n, Core.caused(causes, any)) == True{} : Bool}) ->
  {Core.tries_of(Core.settled(held, id, causes), any) == Some{0n} : Maybe<&2, Nat>}:
  match held:
    case Core.Held{+ids, +turns}:
      start_untried(causes, Core.without(turns, id), any, e)

def Laws.settle_causes_start_untried(held, id, seen, causes, next, any, h, is_caused):
  %rows_of(held, id, seen, causes, next, h) : {Core.tries_of(_, any) == Some{0n} : Maybe<&2, Nat>}
  untried_after(held, id, causes, any, is_caused)

def zero_test(n: Nat) -> Bool:
  Nat.is_eq(n, 0n)

def one_is_not_zero(-n: Nat, e: {1n+n == 0n : Nat}) -> Empty:
  Text.no0(Equal.cong(Nat, Bool, zero_test, 1n+n, 0n, e))

def skip_step(same: Bool, +n: Nat, +e: {Core.one_more(same, n) == 0n : Nat}, +found: Maybe<&2, Nat>, +want: Maybe<&2, Nat>,
  ih: {n == 0n : Nat} -> {found == want : Maybe<&2, Nat>}) -> {Core.tries_if(same, 0n, found) == want : Maybe<&2, Nat>}:
  match same:
    case True{}:
      Empty.absurd({Some{0n} == want : Maybe<&2, Nat>}, one_is_not_zero(n, e))
    case False{}:
      ih(e)

def skip_causes(causes: List<&2, String>, +turns: List<&2, Core.Turn>, +any: String, +e: {Core.caused(causes, any) == 0n : Nat}) ->
  {Core.find(Core.with_causes(causes, turns), any) == Core.find(turns, any) : Maybe<&2, Nat>}:
  match causes:
    case []:
      {==}
    case +x <> +rest:
      skip_step(String.eq(x, any), Core.caused(rest, any), e, Core.find(Core.with_causes(rest, turns), any), Core.find(turns, any), p => skip_causes(rest, turns, any, p))

def tries_after(held: Core.Held, +id: String, +causes: List<&2, String>, +any: String, +other: {String.eq(id, any) == False{} : Bool}, +e: {Core.caused(causes, any) == 0n : Nat}) ->
  {Core.tries_of(Core.settled(held, id, causes), any) == Core.tries_of(held, any) : Maybe<&2, Nat>}:
  match held:
    case Core.Held{+ids, +turns}:
      %without_keeps_tries(turns, id, any, other) : {Core.find(Core.with_causes(causes, Core.without(turns, id)), any) == _ : Maybe<&2, Nat>}
      skip_causes(causes, Core.without(turns, id), any, e)

def Laws.settle_keeps_other_tries(held, id, seen, causes, next, any, h, other, not_caused):
  %rows_of(held, id, seen, causes, next, h) : {Core.tries_of(_, any) == Core.tries_of(held, any) : Maybe<&2, Nat>}
  tries_after(held, id, causes, any, other, not_caused)

# ---- A try.

def some_same(n: Nat, m: Nat, e: {n == m : Nat}) -> {Some{n} == Some{m} : Maybe<&2, Nat>}:
  %e : {Some{n} == Some{_} : Maybe<&2, Nat>}
  {==}

def not_seen_if(same: Bool, +n: Nat, +seen: Nat, +e: {Nat.is_eq(n, seen) == same : Bool}, h: {Some{n} != Some{seen} : Maybe<&2, Nat>}) -> {same == False{} : Bool}:
  match same:
    case False{}:
      {==}
    case True{}:
      Empty.absurd({True{} == False{} : Bool}, h(some_same(n, seen, nat_sound(n, seen, e))))

def not_seen(tries: Maybe<&2, Nat>, +seen: Nat, h: {tries != Some{seen} : Maybe<&2, Nat>}) -> {Core.is_seen(tries, seen) == False{} : Bool}:
  match tries:
    case None{}:
      {==}
    case Some{+n}:
      not_seen_if(Nat.is_eq(n, seen), n, seen, {==}, h)

def Laws.take_needs_the_seen_tries(held, id, seen, next, h):
  match held:
    case Core.Held{+ids, +turns}:
      %Equal.sym(Bool, Core.is_seen(Core.find(turns, id), seen), False{}, not_seen(Core.find(turns, id), seen, h)) :
        {Core.taken_if(_, Core.Held{ids, Core.retried(turns, id, next)}) == Core.Stale{} : Core.Outcome}
      {==}

def tried(held: Core.Held, +id: String, +next: Nat) -> Core.Held:
  match held:
    case Core.Held{ids, turns}:
      Core.Held{ids, Core.retried(turns, id, next)}

def takes(held: Core.Held, +id: String, +seen: Nat, +next: Nat, h: {Core.tries_of(held, id) == Some{seen} : Maybe<&2, Nat>}) ->
  {Core.take(held, id, seen, next) == Core.Saved{tried(held, id, next)} : Core.Outcome}:
  match held:
    case Core.Held{+ids, +turns}:
      %Equal.sym(Maybe<&2, Nat>, Core.find(turns, id), Some{seen}, h) :
        {Core.taken_if(Core.is_seen(_, seen), Core.Held{ids, Core.retried(turns, id, next)}) == Core.Saved{Core.Held{ids, Core.retried(turns, id, next)}} : Core.Outcome}
      %Equal.sym(Bool, Nat.is_eq(seen, seen), True{}, nat_refl(seen)) :
        {Core.taken_if(_, Core.Held{ids, Core.retried(turns, id, next)}) == Core.Saved{Core.Held{ids, Core.retried(turns, id, next)}} : Core.Outcome}
      {==}

def Laws.take_takes(held, id, seen, next, h):
  (tried(held, id, next), takes(held, id, seen, next, h))

def taken_rows(c: Bool, +a: Core.Held, +k: Core.Held, e: {Core.taken_if(c, a) == Core.Saved{k} : Core.Outcome}) -> {a == k : Core.Held}:
  match c:
    case False{}:
      Empty.absurd({a == k : Core.Held}, stale_not_saved(k, e))
    case True{}:
      Equal.cong(Core.Outcome, Core.Held, rows, Core.Saved{a}, Core.Saved{k}, e)

def taken_seen(c: Bool, -a: Core.Held, -k: Core.Held, e: {Core.taken_if(c, a) == Core.Saved{k} : Core.Outcome}) -> {c == True{} : Bool}:
  match c:
    case False{}:
      Empty.absurd({False{} == True{} : Bool}, stale_not_saved(k, e))
    case True{}:
      {==}

def tried_rows(held: Core.Held, +id: String, +seen: Nat, +next: Nat, +now: Core.Held, h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}) ->
  {tried(held, id, next) == now : Core.Held}:
  match held:
    case Core.Held{+ids, +turns}:
      taken_rows(Core.is_seen(Core.find(turns, id), seen), Core.Held{ids, Core.retried(turns, id, next)}, now, h)

def tried_seen(held: Core.Held, +id: String, +seen: Nat, +next: Nat, +now: Core.Held, h: {Core.take(held, id, seen, next) == Core.Saved{now} : Core.Outcome}) ->
  {Core.is_seen(Core.tries_of(held, id), seen) == True{} : Bool}:
  match held:
    case Core.Held{+ids, +turns}:
      taken_seen(Core.is_seen(Core.find(turns, id), seen), Core.Held{ids, Core.retried(turns, id, next)}, now, h)

def new_tries_step(same: Bool, tries: Nat, +next: Nat, +seen: Nat, +before: Maybe<&2, Nat>, +found: Maybe<&2, Nat>,
  e: {Core.is_seen(Core.tries_if(same, tries, before), seen) == True{} : Bool},
  ih: {Core.is_seen(before, seen) == True{} : Bool} -> {found == Some{next} : Maybe<&2, Nat>}) ->
  {Core.tries_if(same, Core.retried_if(same, tries, next), found) == Some{next} : Maybe<&2, Nat>}:
  match same:
    case True{}:
      {==}
    case False{}:
      ih(e)

def new_tries(turns: List<&2, Core.Turn>, +id: String, +seen: Nat, +next: Nat, e: {Core.is_seen(Core.find(turns, id), seen) == True{} : Bool}) ->
  {Core.find(Core.retried(turns, id, next), id) == Some{next} : Maybe<&2, Nat>}:
  match turns:
    case []:
      Empty.absurd({None{} == Some{next} : Maybe<&2, Nat>}, Text.no0(e))
    case Core.Turn{+x, +tries} <> +rest:
      new_tries_step(String.eq(x, id), tries, next, seen, Core.find(rest, id), Core.find(Core.retried(rest, id, next), id), e, p => new_tries(rest, id, seen, next, p))

def tries_now(held: Core.Held, +id: String, +seen: Nat, +next: Nat, e: {Core.is_seen(Core.tries_of(held, id), seen) == True{} : Bool}) ->
  {Core.tries_of(tried(held, id, next), id) == Some{next} : Maybe<&2, Nat>}:
  match held:
    case Core.Held{+ids, +turns}:
      new_tries(turns, id, seen, next, e)

def Laws.take_keeps_the_new_tries(held, id, seen, next, now, h):
  %tried_rows(held, id, seen, next, now, h) : {Core.tries_of(_, id) == Some{next} : Maybe<&2, Nat>}
  tries_now(held, id, seen, next, tried_seen(held, id, seen, next, now, h))

def same_tries_step(same: Bool, +x: String, +tries: Nat, +next: Nat, +id: String, +any: String, +found: Maybe<&2, Nat>,
  +other: {String.eq(id, any) == False{} : Bool}, +e: {String.eq(x, id) == same : Bool}) ->
  {Core.tries_if(String.eq(x, any), Core.retried_if(same, tries, next), found) == Core.tries_if(String.eq(x, any), tries, found) : Maybe<&2, Nat>}:
  match same:
    case True{}:
      %Equal.sym(Bool, String.eq(x, any), False{}, apart(x, id, any, other, e)) :
        {Core.tries_if(_, next, found) == Core.tries_if(_, tries, found) : Maybe<&2, Nat>}
      {==}
    case False{}:
      {==}

def same_tries(turns: List<&2, Core.Turn>, +id: String, +next: Nat, +any: String, +other: {String.eq(id, any) == False{} : Bool}) ->
  {Core.find(Core.retried(turns, id, next), any) == Core.find(turns, any) : Maybe<&2, Nat>}:
  match turns:
    case []:
      {==}
    case Core.Turn{+x, +tries} <> +rest:
      %Equal.sym(Maybe<&2, Nat>, Core.find(Core.retried(rest, id, next), any), Core.find(rest, any), same_tries(rest, id, next, any, other)) :
        {Core.tries_if(String.eq(x, any), Core.retried_if(String.eq(x, id), tries, next), _) == Core.tries_if(String.eq(x, any), tries, Core.find(rest, any)) : Maybe<&2, Nat>}
      same_tries_step(String.eq(x, id), x, tries, next, id, any, Core.find(rest, any), other, {==})

def other_tries_now(held: Core.Held, +id: String, +next: Nat, +any: String, +other: {String.eq(id, any) == False{} : Bool}) ->
  {Core.tries_of(tried(held, id, next), any) == Core.tries_of(held, any) : Maybe<&2, Nat>}:
  match held:
    case Core.Held{+ids, +turns}:
      same_tries(turns, id, next, any, other)

def Laws.take_keeps_other_tries(held, id, seen, next, now, any, h, other):
  %tried_rows(held, id, seen, next, now, h) : {Core.tries_of(_, any) == Core.tries_of(held, any) : Maybe<&2, Nat>}
  other_tries_now(held, id, next, any, other)

def answers_now(held: Core.Held, +id: String, +next: Nat, +any: String) -> {Core.answered(tried(held, id, next), any) == Core.answered(held, any) : Nat}:
  match held:
    case Core.Held{+ids, +turns}:
      {==}

def Laws.take_answers_nothing(held, id, seen, next, now, any, h):
  %tried_rows(held, id, seen, next, now, h) : {Core.answered(_, any) == Core.answered(held, any) : Nat}
  answers_now(held, id, next, any)

def same_turns(turns: List<&2, Core.Turn>, +id: String, +next: Nat, +any: String) ->
  {Core.turns_of(Core.retried(turns, id, next), any) == Core.turns_of(turns, any) : Nat}:
  match turns:
    case []:
      {==}
    case Core.Turn{+x, +tries} <> +rest:
      %Equal.sym(Nat, Core.turns_of(Core.retried(rest, id, next), any), Core.turns_of(rest, any), same_turns(rest, id, next, any)) :
        {Core.one_more(String.eq(x, any), _) == Core.one_more(String.eq(x, any), Core.turns_of(rest, any)) : Nat}
      {==}

def waits_now(held: Core.Held, +id: String, +next: Nat, +any: String) -> {Core.waiting(tried(held, id, next), any) == Core.waiting(held, any) : Nat}:
  match held:
    case Core.Held{+ids, +turns}:
      same_turns(turns, id, next, any)

def Laws.take_drops_nothing(held, id, seen, next, now, any, h):
  %tried_rows(held, id, seen, next, now, h) : {Core.waiting(_, any) == Core.waiting(held, any) : Nat}
  waits_now(held, id, next, any)

def number_of(m: Maybe<&2, Nat>) -> Nat:
  Maybe.default(&2, Nat, m, 0n)

def Laws.take_is_given_once(held, id, seen, next, now, second, h, moved):
  Laws.take_needs_the_seen_tries(now, id, seen, second, p =>
    moved(Equal.cong(Maybe<&2, Nat>, Nat, number_of, Some{next}, Some{seen},
      Equal.trans(Maybe<&2, Nat>, Some{next}, Core.tries_of(now, id), Some{seen},
        Equal.sym(Maybe<&2, Nat>, Core.tries_of(now, id), Some{next}, Laws.take_keeps_the_new_tries(held, id, seen, next, now, h)), p))))

# ---- Any number of steps, in any order.

def positive_right(a: Nat, +b: Nat, e: {Nat.is_lt(0n, b) == True{} : Bool}) -> {Nat.is_lt(0n, Nat.add(a, b)) == True{} : Bool}:
  match a:
    case 0n:
      e
    case 1n+p:
      {==}

def positive_middle(a: Nat, c: Nat, +w: Nat, e: {Nat.is_lt(0n, Nat.add(a, w)) == True{} : Bool}) -> {Nat.is_lt(0n, Nat.add(a, Nat.add(c, w))) == True{} : Bool}:
  match a:
    case 0n:
      positive_right(c, w, e)
    case 1n+p:
      {==}

def answered_settle(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == o : Core.Outcome}, +h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, Core.answered(Core.kept(held, o), id)) == True{} : Bool}:
  match o:
    case Core.Saved{+next}:
      %Equal.sym(Nat, Core.answered(next, id), Nat.add(Core.caused([self], id), Core.answered(held, id)), Laws.settle_adds_one_answer(held, self, seen, causes, next, id, e)) :
        {Nat.is_lt(0n, _) == True{} : Bool}
      positive_right(Core.caused([self], id), Core.answered(held, id), h)
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def taken_not_clash(c: Bool, -a: Core.Held, e: {Core.taken_if(c, a) == Core.Clash{} : Core.Outcome}) -> Empty:
  match c:
    case True{}:
      clash_not_saved(a, Equal.sym(Core.Outcome, Core.Saved{a}, Core.Clash{}, e))
    case False{}:
      stale_not_clash(Equal.sym(Core.Outcome, Core.Stale{}, Core.Clash{}, e))

def answered_take(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: Nat, +next: Nat, +id: String,
  +e: {Core.take(held, self, seen, next) == o : Core.Outcome}, +h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, Core.answered(Core.kept(held, o), id)) == True{} : Bool}:
  match o:
    case Core.Saved{+now}:
      %Equal.sym(Nat, Core.answered(now, id), Core.answered(held, id), Laws.take_answers_nothing(held, self, seen, next, now, id, e)) :
        {Nat.is_lt(0n, _) == True{} : Bool}
      h
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def answered_after(step: Core.Step, +held: Core.Held, +id: String, +h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, Core.answered(Core.after(held, step), id)) == True{} : Bool}:
  match step:
    case Core.Settle{Core.Batch{+self, +seen, +causes}}:
      answered_settle(Core.settle(held, Core.Batch{self, seen, causes}), held, self, seen, causes, id, {==}, h)
    case Core.Take{+self, +seen, +next}:
      answered_take(Core.take(held, self, seen, next), held, self, seen, next, id, {==}, h)

def answered_run(steps: List<&2, Core.Step>, +held: Core.Held, +id: String, +h: {Nat.is_lt(0n, Core.answered(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, Core.answered(Core.run(steps, held), id)) == True{} : Bool}:
  match steps:
    case []:
      h
    case +step <> +rest:
      answered_run(rest, Core.after(held, step), id, answered_after(step, held, id, h))

def Laws.answered_for_ever(held, steps, id, seen, causes, h):
  Laws.settle_answered_is_stale(Core.run(steps, held), id, seen, causes, answered_run(steps, held, id, h))

def total(+held: Core.Held, +id: String) -> Nat:
  Nat.add(Core.answered(held, id), Core.waiting(held, id))

# What one save does to the count of one id: an id that is saved now, and every other one.
def total_self(+held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == Core.Saved{next} : Core.Outcome}, +same: {String.eq(self, id) == True{} : Bool}) ->
  {total(next, id) == 1n : Nat}:
  %Text.eq_sound(self, id, same) : {total(next, _) == 1n : Nat}
  %Equal.sym(Nat, Core.waiting(next, self), 0n, Laws.settle_ends_the_wait(held, self, seen, causes, next, e)) : {Nat.add(Core.answered(next, self), _) == 1n : Nat}
  %Equal.sym(Nat, Core.answered(next, self), Nat.add(Core.caused([self], self), Core.answered(held, self)), Laws.settle_adds_one_answer(held, self, seen, causes, next, self, e)) :
    {Nat.add(_, 0n) == 1n : Nat}
  %Equal.sym(Nat, Core.answered(held, self), 0n, first_of(held, self, seen, causes, next, e)) : {Nat.add(Nat.add(Core.caused([self], self), _), 0n) == 1n : Nat}
  %Equal.sym(Bool, String.eq(self, self), True{}, Text.eq_refl(self)) : {Nat.add(Nat.add(Core.one_more(_, 0n), 0n), 0n) == 1n : Nat}
  {==}

def total_other(+held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == Core.Saved{next} : Core.Outcome}, +other: {String.eq(self, id) == False{} : Bool}) ->
  {total(next, id) == Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))) : Nat}:
  %Equal.sym(Nat, Core.waiting(next, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id)), Laws.settle_makes_causes_wait(held, self, seen, causes, next, id, e, other)) :
    {Nat.add(Core.answered(next, id), _) == Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))) : Nat}
  %Equal.sym(Nat, Core.answered(next, id), Nat.add(Core.caused([self], id), Core.answered(held, id)), Laws.settle_adds_one_answer(held, self, seen, causes, next, id, e)) :
    {Nat.add(_, Nat.add(Core.caused(causes, id), Core.waiting(held, id))) == Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))) : Nat}
  %Equal.sym(Bool, String.eq(self, id), False{}, other) :
    {Nat.add(Nat.add(Core.one_more(_, 0n), Core.answered(held, id)), Nat.add(Core.caused(causes, id), Core.waiting(held, id))) == Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))) : Nat}
  {==}

def total_taken(+held: Core.Held, +self: String, +seen: Nat, +next: Nat, +now: Core.Held, +id: String,
  +e: {Core.take(held, self, seen, next) == Core.Saved{now} : Core.Outcome}) -> {total(now, id) == total(held, id) : Nat}:
  %Equal.sym(Nat, Core.answered(now, id), Core.answered(held, id), Laws.take_answers_nothing(held, self, seen, next, now, id, e)) :
    {Nat.add(_, Core.waiting(now, id)) == total(held, id) : Nat}
  %Equal.sym(Nat, Core.waiting(now, id), Core.waiting(held, id), Laws.take_drops_nothing(held, self, seen, next, now, id, e)) :
    {Nat.add(Core.answered(held, id), _) == total(held, id) : Nat}
  {==}

def known_saved(same: Bool, +held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == Core.Saved{next} : Core.Outcome}, +eq: {String.eq(self, id) == same : Bool},
  +h: {Nat.is_lt(0n, total(held, id)) == True{} : Bool}) -> {Nat.is_lt(0n, total(next, id)) == True{} : Bool}:
  match same:
    case True{}:
      %Equal.sym(Nat, total(next, id), 1n, total_self(held, self, seen, causes, next, id, e, eq)) : {Nat.is_lt(0n, _) == True{} : Bool}
      {==}
    case False{}:
      %Equal.sym(Nat, total(next, id), Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))), total_other(held, self, seen, causes, next, id, e, eq)) :
        {Nat.is_lt(0n, _) == True{} : Bool}
      positive_middle(Core.answered(held, id), Core.caused(causes, id), Core.waiting(held, id), h)

def known_settle(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == o : Core.Outcome}, +h: {Nat.is_lt(0n, total(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, total(Core.kept(held, o), id)) == True{} : Bool}:
  match o:
    case Core.Saved{+next}:
      known_saved(String.eq(self, id), held, self, seen, causes, next, id, e, {==}, h)
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def known_take(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: Nat, +next: Nat, +id: String,
  +e: {Core.take(held, self, seen, next) == o : Core.Outcome}, +h: {Nat.is_lt(0n, total(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, total(Core.kept(held, o), id)) == True{} : Bool}:
  match o:
    case Core.Saved{+now}:
      %Equal.sym(Nat, total(now, id), total(held, id), total_taken(held, self, seen, next, now, id, e)) : {Nat.is_lt(0n, _) == True{} : Bool}
      h
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def known_after(step: Core.Step, +held: Core.Held, +id: String, +h: {Nat.is_lt(0n, total(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, total(Core.after(held, step), id)) == True{} : Bool}:
  match step:
    case Core.Settle{Core.Batch{+self, +seen, +causes}}:
      known_settle(Core.settle(held, Core.Batch{self, seen, causes}), held, self, seen, causes, id, {==}, h)
    case Core.Take{+self, +seen, +next}:
      known_take(Core.take(held, self, seen, next), held, self, seen, next, id, {==}, h)

def known_run(steps: List<&2, Core.Step>, +held: Core.Held, +id: String, +h: {Nat.is_lt(0n, total(held, id)) == True{} : Bool}) ->
  {Nat.is_lt(0n, total(Core.run(steps, held), id)) == True{} : Bool}:
  match steps:
    case []:
      h
    case +step <> +rest:
      known_run(rest, Core.after(held, step), id, known_after(step, held, id, h))

def Laws.never_lost(held, steps, id, h):
  known_run(steps, held, id, h)

def caused_here(+held: Core.Held, +self: String, +x: String, +id: String, +rest: List<&2, String>,
  +new: {Core.is_new(held, self, x, rest) == True{} : Bool}, +eq: {String.eq(x, id) == True{} : Bool}) ->
  {Nat.add(Core.answered(held, id), Nat.add(1n+Core.caused(rest, id), Core.waiting(held, id))) == 1n : Nat}:
  %Text.eq_sound(x, id, eq) : {Nat.add(Core.answered(held, _), Nat.add(1n+Core.caused(rest, _), Core.waiting(held, _))) == 1n : Nat}
  %Equal.sym(Nat, Core.answered(held, x), 0n, nat_sound(Core.answered(held, x), 0n,
    and_l(Nat.is_eq(Core.answered(held, x), 0n), Nat.is_eq(Core.waiting(held, x), 0n), and_l(unused(held, x), alone(self, x, rest), new)))) :
    {Nat.add(_, Nat.add(1n+Core.caused(rest, x), Core.waiting(held, x))) == 1n : Nat}
  %Equal.sym(Nat, Core.waiting(held, x), 0n, nat_sound(Core.waiting(held, x), 0n,
    and_r(Nat.is_eq(Core.answered(held, x), 0n), Nat.is_eq(Core.waiting(held, x), 0n), and_l(unused(held, x), alone(self, x, rest), new)))) :
    {Nat.add(1n+Core.caused(rest, x), _) == 1n : Nat}
  %Equal.sym(Nat, Core.caused(rest, x), 0n, nat_sound(Core.caused(rest, x), 0n,
    and_r(Bool.not(String.eq(self, x)), Nat.is_eq(Core.caused(rest, x), 0n), and_r(unused(held, x), alone(self, x, rest), new)))) :
    {Nat.add(1n+_, 0n) == 1n : Nat}
  {==}

def once_step(same: Bool, +held: Core.Held, +self: String, +x: String, +id: String, +rest: List<&2, String>,
  +new: {Core.is_new(held, self, x, rest) == True{} : Bool}, +eq: {String.eq(x, id) == same : Bool},
  ih: {Nat.is_le(Nat.add(Core.answered(held, id), Nat.add(Core.caused(rest, id), Core.waiting(held, id))), 1n) == True{} : Bool}) ->
  {Nat.is_le(Nat.add(Core.answered(held, id), Nat.add(Core.one_more(same, Core.caused(rest, id)), Core.waiting(held, id))), 1n) == True{} : Bool}:
  match same:
    case True{}:
      %Equal.sym(Nat, Nat.add(Core.answered(held, id), Nat.add(1n+Core.caused(rest, id), Core.waiting(held, id))), 1n, caused_here(held, self, x, id, rest, new, eq)) :
        {Nat.is_le(_, 1n) == True{} : Bool}
      {==}
    case False{}:
      ih

def once_caused(causes: List<&2, String>, +held: Core.Held, +self: String, +id: String,
  +new: {Core.are_new(causes, held, self) == True{} : Bool}, +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) ->
  {Nat.is_le(Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))), 1n) == True{} : Bool}:
  match causes:
    case []:
      h
    case +x <> +rest:
      once_step(String.eq(x, id), held, self, x, id, rest, new_head(held, self, x, rest, new), {==},
        once_caused(rest, held, self, id, new_tail(held, self, x, rest, new), h))

def once_saved(same: Bool, +held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +next: Core.Held, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == Core.Saved{next} : Core.Outcome}, +eq: {String.eq(self, id) == same : Bool},
  +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) -> {Nat.is_le(total(next, id), 1n) == True{} : Bool}:
  match same:
    case True{}:
      %Equal.sym(Nat, total(next, id), 1n, total_self(held, self, seen, causes, next, id, e, eq)) : {Nat.is_le(_, 1n) == True{} : Bool}
      {==}
    case False{}:
      %Equal.sym(Nat, total(next, id), Nat.add(Core.answered(held, id), Nat.add(Core.caused(causes, id), Core.waiting(held, id))), total_other(held, self, seen, causes, next, id, e, eq)) :
        {Nat.is_le(_, 1n) == True{} : Bool}
      once_caused(causes, held, self, id, new_of(held, self, seen, causes, next, e), h)

def once_settle(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +id: String,
  +e: {Core.settle(held, Core.Batch{self, seen, causes}) == o : Core.Outcome}, +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) ->
  {Nat.is_le(total(Core.kept(held, o), id), 1n) == True{} : Bool}:
  match o:
    case Core.Saved{+next}:
      once_saved(String.eq(self, id), held, self, seen, causes, next, id, e, {==}, h)
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def once_take(+o: Core.Outcome, +held: Core.Held, +self: String, +seen: Nat, +next: Nat, +id: String,
  +e: {Core.take(held, self, seen, next) == o : Core.Outcome}, +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) ->
  {Nat.is_le(total(Core.kept(held, o), id), 1n) == True{} : Bool}:
  match o:
    case Core.Saved{+now}:
      %Equal.sym(Nat, total(now, id), total(held, id), total_taken(held, self, seen, next, now, id, e)) : {Nat.is_le(_, 1n) == True{} : Bool}
      h
    case Core.Stale{}:
      h
    case Core.Clash{}:
      h

def once_after(step: Core.Step, +held: Core.Held, +id: String, +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) ->
  {Nat.is_le(total(Core.after(held, step), id), 1n) == True{} : Bool}:
  match step:
    case Core.Settle{Core.Batch{+self, +seen, +causes}}:
      once_settle(Core.settle(held, Core.Batch{self, seen, causes}), held, self, seen, causes, id, {==}, h)
    case Core.Take{+self, +seen, +next}:
      once_take(Core.take(held, self, seen, next), held, self, seen, next, id, {==}, h)

def once_run(steps: List<&2, Core.Step>, +held: Core.Held, +id: String, +h: {Nat.is_le(total(held, id), 1n) == True{} : Bool}) ->
  {Nat.is_le(total(Core.run(steps, held), id), 1n) == True{} : Bool}:
  match steps:
    case []:
      h
    case +step <> +rest:
      once_run(rest, Core.after(held, step), id, once_after(step, held, id, h))

def Laws.never_twice(steps, id):
  once_run(steps, Core.empty(), id, {==})

# ---- A store that shows the rule only some of its rows.

def same_answered(+a: Core.Held, +b: Core.Held, +id: String, +rest: List<&2, String>, +e: {Core.agree(id <> rest, a, b) == True{} : Bool}) ->
  {Core.answered(a, id) == Core.answered(b, id) : Nat}:
  nat_sound(Core.answered(a, id), Core.answered(b, id),
    and_l(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id)),
      and_l(Bool.and(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id))), Core.agree(rest, a, b), e)))

def same_waiting(+a: Core.Held, +b: Core.Held, +id: String, +rest: List<&2, String>, +e: {Core.agree(id <> rest, a, b) == True{} : Bool}) ->
  {Core.waiting(a, id) == Core.waiting(b, id) : Nat}:
  nat_sound(Core.waiting(a, id), Core.waiting(b, id),
    and_r(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id)),
      and_l(Bool.and(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id))), Core.agree(rest, a, b), e)))

def same_rest(+a: Core.Held, +b: Core.Held, +id: String, +rest: List<&2, String>, +e: {Core.agree(id <> rest, a, b) == True{} : Bool}) ->
  {Core.agree(rest, a, b) == True{} : Bool}:
  and_r(Bool.and(Nat.is_eq(Core.answered(a, id), Core.answered(b, id)), Nat.is_eq(Core.waiting(a, id), Core.waiting(b, id))), Core.agree(rest, a, b), e)

def same_new(causes: List<&2, String>, +a: Core.Held, +b: Core.Held, +self: String, +e: {Core.agree(causes, a, b) == True{} : Bool}) ->
  {Core.are_new(causes, a, self) == Core.are_new(causes, b, self) : Bool}:
  match causes:
    case []:
      {==}
    case +id <> +rest:
      %same_new(rest, a, b, self, same_rest(a, b, id, rest, e)) :
        {Bool.and(Core.is_new(a, self, id, rest), Core.are_new(rest, a, self)) == Bool.and(Core.is_new(b, self, id, rest), _) : Bool}
      %same_answered(a, b, id, rest, e) :
        {Bool.and(Core.is_new(a, self, id, rest), Core.are_new(rest, a, self)) == Bool.and(Bool.and(Bool.and(Nat.is_eq(_, 0n), Nat.is_eq(Core.waiting(b, id), 0n)), alone(self, id, rest)), Core.are_new(rest, a, self)) : Bool}
      %same_waiting(a, b, id, rest, e) :
        {Bool.and(Core.is_new(a, self, id, rest), Core.are_new(rest, a, self)) == Bool.and(Bool.and(Bool.and(Nat.is_eq(Core.answered(a, id), 0n), Nat.is_eq(_, 0n)), alone(self, id, rest)), Core.are_new(rest, a, self)) : Bool}
      {==}

# The second store's save, decided by what the first one shows.
def same_questions(+a: Core.Held, +b: Core.Held, +id: String, +seen: List<&2, Core.Seen>, +causes: List<&2, String>, +e: {Core.agree(id <> causes, a, b) == True{} : Bool}) ->
  {Core.settle(b, Core.Batch{id, seen, causes}) == Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)) : Core.Outcome}:
  %same_new(causes, a, b, id, same_rest(a, b, id, causes, e)) :
    {Core.outcome_if(current(b, id, seen), _, Core.settled(b, id, causes)) == Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)) : Core.Outcome}
  %same_answered(a, b, id, causes, e) :
    {Core.outcome_if(Bool.and(Nat.is_eq(_, 0n), Core.unchanged(seen)), Core.are_new(causes, a, id), Core.settled(b, id, causes)) == Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)) : Core.Outcome}
  {==}

def stale_too(c: Bool, n: Bool, +a: Core.Held, +b: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Stale{} : Core.Outcome}) -> {Core.outcome_if(c, n, b) == Core.Stale{} : Core.Outcome}:
  match c n:
    case False{} _:
      {==}
    case True{} False{}:
      e
    case True{} True{}:
      Empty.absurd({Core.Saved{b} == Core.Stale{} : Core.Outcome}, stale_not_saved(a, Equal.sym(Core.Outcome, Core.Saved{a}, Core.Stale{}, e)))

def clash_too(c: Bool, n: Bool, +a: Core.Held, +b: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Clash{} : Core.Outcome}) -> {Core.outcome_if(c, n, b) == Core.Clash{} : Core.Outcome}:
  match c n:
    case False{} _:
      e
    case True{} False{}:
      {==}
    case True{} True{}:
      Empty.absurd({Core.Saved{b} == Core.Clash{} : Core.Outcome}, clash_not_saved(a, Equal.sym(Core.Outcome, Core.Saved{a}, Core.Clash{}, e)))

def saved_too(c: Bool, n: Bool, -a: Core.Held, +b: Core.Held, -k: Core.Held, e: {Core.outcome_if(c, n, a) == Core.Saved{k} : Core.Outcome}) -> {Core.outcome_if(c, n, b) == Core.Saved{b} : Core.Outcome}:
  match c n:
    case False{} _:
      Empty.absurd({Core.Stale{} == Core.Saved{b} : Core.Outcome}, stale_not_saved(k, e))
    case True{} False{}:
      Empty.absurd({Core.Clash{} == Core.Saved{b} : Core.Outcome}, clash_not_saved(k, e))
    case True{} True{}:
      {==}

def Laws.partial_view_stale(a, b, id, seen, causes, same, h):
  Equal.trans(Core.Outcome, Core.settle(b, Core.Batch{id, seen, causes}), Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)), Core.Stale{},
    same_questions(a, b, id, seen, causes, same),
    stale_too(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(a, id, causes), Core.settled(b, id, causes), h))

def Laws.partial_view_clash(a, b, id, seen, causes, same, h):
  Equal.trans(Core.Outcome, Core.settle(b, Core.Batch{id, seen, causes}), Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)), Core.Clash{},
    same_questions(a, b, id, seen, causes, same),
    clash_too(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(a, id, causes), Core.settled(b, id, causes), h))

def Laws.partial_view_saved(a, b, id, seen, causes, next, same, h):
  (Core.settled(b, id, causes),
    Equal.trans(Core.Outcome, Core.settle(b, Core.Batch{id, seen, causes}), Core.outcome_if(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(b, id, causes)), Core.Saved{Core.settled(b, id, causes)},
      same_questions(a, b, id, seen, causes, same),
      saved_too(current(a, id, seen), Core.are_new(causes, a, id), Core.settled(a, id, causes), Core.settled(b, id, causes), next, h)))
