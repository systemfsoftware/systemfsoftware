# The save rule: what is waiting to run, what was answered, and what one save or one try may change.
# An id names one command for ever. A request from outside has an id nobody used before; a command caused by another
# one gets its id from that one.

import Base

# One command that waits to run, and how often it was tried.
# EXTERNAL_INPUT
type Turn is Data:
  Turn{id: String, tries: Nat}

# Everything that is kept: the ids that have an answer, and the commands that still wait.
# EXTERNAL_INPUT
type Held is Data:
  Held{answered: List<&2, String>, waiting: List<&2, Turn>}

# One record a command was decided on: its version when it was read, and its version at the moment of saving.
# EXTERNAL_INPUT
type Seen is Data:
  Seen{read: Nat, now: Nat}

# One save: the command that now has its answer, the records it was decided on, and the ids of the commands it causes.
# EXTERNAL_INPUT
type Batch is Data:
  Batch{id: String, seen: List<&2, Seen>, causes: List<&2, String>}

# The answer to a save or a try. `Stale`: somebody else was first. `Clash`: a caused id is already in use, or is
# caused twice. Both change nothing.
type Outcome is Data:
  Saved{held: Held}
  Stale{}
  Clash{}

# One thing that happens to what is kept: a save, or a worker that takes a waiting command to try it. The worker names
# the number of tries it saw, and the number to keep from now on.
# EXTERNAL_INPUT
type Step is Data:
  Settle{batch: Batch}
  Take{id: String, seen: Nat, next: Nat}

# Nothing answered and nothing waiting.
def empty() -> Held:
  Held{[], []}

def one_more(same: Bool, n: Nat) -> Nat:
  match same:
    case True{}:
      1n+n
    case False{}:
      n

# How many times an id stands in a list of ids.
def caused(causes: List<&2, String>, +id: String) -> Nat:
  match causes:
    case []:
      0n
    case x <> xs:
      one_more(String.eq(x, id), caused(xs, id))

def turns_of(turns: List<&2, Turn>, +id: String) -> Nat:
  match turns:
    case []:
      0n
    case Turn{x, _} <> rest:
      one_more(String.eq(x, id), turns_of(rest, id))

def tries_if(same: Bool, tries: Nat, rest: Maybe<&2, Nat>) -> Maybe<&2, Nat>:
  match same:
    case True{}:
      Some{tries}
    case False{}:
      rest

def find(turns: List<&2, Turn>, +id: String) -> Maybe<&2, Nat>:
  match turns:
    case []:
      None{}
    case Turn{x, tries} <> rest:
      tries_if(String.eq(x, id), tries, find(rest, id))

# How many times an id stands among the answered ids.
def answered(held: Held, id: String) -> Nat:
  match held:
    case Held{ids, _}:
      caused(ids, id)

# How many times an id stands among the waiting commands.
def waiting(held: Held, id: String) -> Nat:
  match held:
    case Held{_, turns}:
      turns_of(turns, id)

# The tries kept for a waiting id, or nothing when it does not wait.
def tries_of(held: Held, id: String) -> Maybe<&2, Nat>:
  match held:
    case Held{_, turns}:
      find(turns, id)

# Whether every record still has the version that was read.
def unchanged(seen: List<&2, Seen>) -> Bool:
  match seen:
    case []:
      True{}
    case Seen{read, now} <> rest:
      Bool.and(Nat.is_eq(read, now), unchanged(rest))

def is_new(+held: Held, self: String, +id: String, others: List<&2, String>) -> Bool:
  Bool.and(
    Bool.and(Nat.is_eq(answered(held, id), 0n), Nat.is_eq(waiting(held, id), 0n)),
    Bool.and(Bool.not(String.eq(self, id)), Nat.is_eq(caused(others, id), 0n)))

def are_new(causes: List<&2, String>, +held: Held, +self: String) -> Bool:
  match causes:
    case []:
      True{}
    case +id <> +rest:
      Bool.and(is_new(held, self, id, rest), are_new(rest, held, self))

# Whether no caused id is answered, waiting, the id of the batch itself, or caused twice.
def all_new(held: Held, batch: Batch) -> Bool:
  match batch:
    case Batch{id, _, causes}:
      are_new(causes, held, id)

# Whether two stores show the same about every id in the list: as often answered, and as often waiting.
def agree(ids: List<&2, String>, +a: Held, +b: Held) -> Bool:
  match ids:
    case []:
      True{}
    case +id <> rest:
      Bool.and(
        Bool.and(Nat.is_eq(answered(a, id), answered(b, id)), Nat.is_eq(waiting(a, id), waiting(b, id))),
        agree(rest, a, b))

def without_if(same: Bool, turn: Turn, rest: List<&2, Turn>) -> List<&2, Turn>:
  match same:
    case True{}:
      rest
    case False{}:
      turn <> rest

def without(turns: List<&2, Turn>, +id: String) -> List<&2, Turn>:
  match turns:
    case []:
      []
    case Turn{+x, tries} <> rest:
      without_if(String.eq(x, id), Turn{x, tries}, without(rest, id))

def with_causes(causes: List<&2, String>, turns: List<&2, Turn>) -> List<&2, Turn>:
  match causes:
    case []:
      turns
    case id <> rest:
      Turn{id, 0n} <> with_causes(rest, turns)

def settled(held: Held, +id: String, causes: List<&2, String>) -> Held:
  match held:
    case Held{ids, turns}:
      Held{id <> ids, with_causes(causes, without(turns, id))}

def outcome_if(current: Bool, new: Bool, next: Held) -> Outcome:
  match current new:
    case False{} _:
      Stale{}
    case True{} False{}:
      Clash{}
    case True{} True{}:
      Saved{next}

# Saves an answer and the commands it causes, all or nothing. A caused command starts with no tries. `Stale` is
# decided first, and `Clash` only for a save that is not stale.
def settle(+held: Held, batch: Batch) -> Outcome:
  match batch:
    case Batch{+id, seen, +causes}:
      outcome_if(
        Bool.and(Nat.is_eq(answered(held, id), 0n), unchanged(seen)),
        are_new(causes, held, id),
        settled(held, id, causes))

def retried_if(same: Bool, tries: Nat, next: Nat) -> Nat:
  match same:
    case True{}:
      next
    case False{}:
      tries

def retried(turns: List<&2, Turn>, +id: String, +next: Nat) -> List<&2, Turn>:
  match turns:
    case []:
      []
    case Turn{+x, tries} <> rest:
      Turn{x, retried_if(String.eq(x, id), tries, next)} <> retried(rest, id, next)

def is_seen(tries: Maybe<&2, Nat>, seen: Nat) -> Bool:
  match tries:
    case None{}:
      False{}
    case Some{n}:
      Nat.is_eq(n, seen)

def taken_if(current: Bool, next: Held) -> Outcome:
  match current:
    case False{}:
      Stale{}
    case True{}:
      Saved{next}

# Gives one worker the turn of a waiting command, if its tries are still the number the worker saw.
def take(held: Held, +id: String, seen: Nat, next: Nat) -> Outcome:
  match held:
    case Held{ids, +turns}:
      taken_if(is_seen(find(turns, id), seen), Held{ids, retried(turns, id, next)})

# What is kept after an outcome: the saved rows, or what was there when it was refused.
def kept(held: Held, outcome: Outcome) -> Held:
  match outcome:
    case Saved{next}:
      next
    case Stale{}:
      held
    case Clash{}:
      held

# What is kept after one step. A refused step leaves it as it was.
def after(+held: Held, step: Step) -> Held:
  match step:
    case Settle{batch}:
      kept(held, settle(held, batch))
    case Take{id, seen, next}:
      kept(held, take(held, id, seen, next))

# What is kept after many steps, in order.
def run(steps: List<&2, Step>, held: Held) -> Held:
  match steps:
    case []:
      held
    case step <> rest:
      run(rest, after(held, step))
