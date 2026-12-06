# The example cell's specification: a purchase-order lifecycle with one
# type per state, its bounded fields, and the predicates LAWS.bend speaks
# in.
#
# This file is fixed before the implementation exists. It holds types,
# the pipeline's signatures, and the predicates the laws are stated in;
# main.bend implements the signatures and PROOF.bend proves the laws
# against it.
# Nothing here reaches the compiled core: every def below is dead
# specification code, and the states are plain data.

import Base

# Limits
# ------
# A draft carries one to eight line items, each of one to ninety-nine
# units at up to a million per unit, and a note of at most sixty-four
# characters. A priced order therefore stays below 2^32
# (8 * 99 * 1000000 = 792000000), so pricing a well-formed draft cannot
# wrap.

def Cap.Lines() -> Nat:
  8n

def Cap.Qty() -> U32:
  99

def Cap.Unit() -> U32:
  1000000

def Cap.Note() -> Nat:
  64n

# a computed check as a type: Unit when b is True, Empty when it is False
def Holds(b: Bool) -> Type:
  match b:
    case True{}:
      Unit
    case False{}:
      Empty

# Time
# ----
# A 64-bit decision timestamp, most significant word first. Bend 2.0.40
# has no 64-bit integer (only Nat, U32 and F32), so two words carry it;
# how the boundary presents it is the code generator's decision.

type Stamp is Data:
  Stamp{hi: U32, lo: U32}

def Stamp.le(a: Stamp, b: Stamp) -> Bool:
  match a b:
    case Stamp{+ahi, +alo} Stamp{+bhi, +blo}:
      U32.is_lt(ahi, bhi) || (U32.is_eq(ahi, bhi) && U32.is_le(alo, blo))

# Orders
# ------
# The immutable core of an order, carried by every state unchanged.

type Line is Data:
  Line{sku: U32, qty: U32, unit: U32}

def Line.qty_ok(+q: U32) -> Bool:
  U32.is_ge(q, 1) && U32.is_le(q, Cap.Qty())

def Line.total(l: Line) -> U32:
  Line{_, qty, unit} = l
  (qty * unit : U32)

def Line.fits(l: Line) -> Bool:
  Line{sku, qty, unit} = l
  U32.is_ne(sku, 0) && (Line.qty_ok(qty) && U32.is_le(unit, Cap.Unit()))

type Order is Data:
  Order{id: U32, lines: List<&2, Line>, note: String}

def Price.of(xs: List<&2, Line>) -> U32:
  match xs:
    case Nil{}:
      0
    case h <> t:
      (Line.total(h) + Price.of(t) : U32)

# an order's price: the sum over its lines
def Order.total(o: Order) -> U32:
  Order{_, lines, _} = o
  Price.of(lines)

def Lines.fits(xs: List<&2, Line>) -> Bool:
  match xs:
    case Nil{}:
      True{}
    case h <> t:
      Line.fits(h) && Lines.fits(t)

def Lines.empty(xs: List<&2, Line>) -> Bool:
  match xs:
    case Nil{}:
      True{}
    case h <> t:
      False{}

# at most n line items
def Lines.at_most(n: Nat, xs: List<&2, Line>) -> Bool:
  match n:
    case 0n:
      Lines.empty(xs)
    case 1n+p:
      match xs:
        case Nil{}:
          True{}
        case h <> t:
          Lines.at_most(p, t)

def Lines.count_ok(+xs: List<&2, Line>) -> Bool:
  Bool.not(Lines.empty(xs)) && (Lines.at_most(Cap.Lines(), xs) && Lines.fits(xs))

def Note.fits(s: String) -> Bool:
  Nat.is_le(String.length(s), Cap.Note())

def Order.fits(o: Order) -> Bool:
  Order{id, lines, note} = o
  U32.is_ne(id, 0) && (Lines.count_ok(lines) && Note.fits(note))

def Order.ok(o: Order) -> Type:
  Holds(Order.fits(o))

def Order.flawed(o: Order) -> Type:
  Holds(Bool.not(Order.fits(o)))

# States
# ------
# One type per lifecycle state, so a step can only be called on the state
# it takes. How submit gets from a draft to a submitted order is
# main.bend's business, not the spec's.

type Drafted is Data:
  Drafted{order: Order}

type Submitted is Data:
  Submitted{order: Order, total: U32, at: Stamp}

type Approved is Data:
  Approved{order: Order, total: U32, submitted_at: Stamp, decided_at: Stamp}

type Rejected is Data:
  Rejected{order: Order, submitted_at: Stamp, decided_at: Stamp, reason: Reason}

type Reason is Data:
  EmptyId{}
  EmptyLines{}
  TooManyLines{}
  LineOutOfRange{}
  NoteTooLong{}
  StampWentBack{}
  PriceMismatch{}

type CellError is Data:
  CellError{reason: Reason}

# Invariants
# ----------
# Every state past the draft keeps a fitting order and the total pricing
# it. The submitted and decided states carry the stamps of the decision.

# total is the order's price, as a type equality, so it holds wherever the
# price itself is carried along unchanged
def Price.ok(+order: Order, total: U32) -> Type:
  {total == Order.total(order) : U32}

def Submitted.ok_fields(+order: Order, total: U32) -> Type:
  (Order.ok(order) & Price.ok(order, total))

def Submitted.ok(s: Submitted) -> Type:
  Submitted{order, total, _} = s
  Submitted.ok_fields(order, total)

def Submitted.at_ok(s: Submitted, at: Stamp) -> Type:
  Submitted{order, total, +s_at} = s
  (Submitted.ok_fields(order, total) & {s_at == at : Stamp})

def Approved.ok(a: Approved) -> Type:
  Approved{order, total, _, _} = a
  (Order.ok(order) & Price.ok(order, total))

def Rejected.ok(j: Rejected) -> Type:
  Rejected{order, _, _, _} = j
  Order.ok(order)

# what a step carries forward from the state it took: the same order, and
# past submission the same total and submission stamp
def Submitted.keeps(d: Drafted, s: Submitted) -> Type:
  Drafted{+dorder} = d
  Submitted{+order, _, _} = s
  {order == dorder : Order}

def Approved.keeps(s: Submitted, a: Approved) -> Type:
  Submitted{+sorder, +stotal, +sat} = s
  Approved{+order, +total, +sub_at, _} = a
  ({order == sorder : Order} & ({total == stotal : U32} & {sub_at == sat : Stamp}))

def Rejected.keeps(s: Submitted, why: Reason, j: Rejected) -> Type:
  Submitted{+sorder, _, +sat} = s
  Rejected{+order, +sub_at, _, +reason} = j
  ({order == sorder : Order} & ({sub_at == sat : Stamp} & {reason == why : Reason}))

def Drafted.ok(d: Drafted) -> Type:
  Drafted{order} = d
  Order.ok(order)

def Drafted.flawed(d: Drafted) -> Type:
  Drafted{order} = d
  Order.flawed(order)

# Refusal reasons
# ---------------
# A refusal must name a constraint the input actually breaks.

def Reason.applies(o: Order, r: Reason) -> Bool:
  Order{id, lines, note} = o
  match r:
    case EmptyId{}:
      U32.is_eq(id, 0)
    case EmptyLines{}:
      Lines.empty(lines)
    case TooManyLines{}:
      Bool.not(Lines.at_most(Cap.Lines(), lines))
    case LineOutOfRange{}:
      Bool.not(Lines.fits(lines))
    case NoteTooLong{}:
      Bool.not(Note.fits(note))
    case StampWentBack{}:
      False{}
    case PriceMismatch{}:
      False{}

def Submitted.breaks(s: Submitted, r: Reason) -> Bool:
  Submitted{+order, total, _} = s
  match r:
    case PriceMismatch{}:
      U32.is_ne(total, Order.total(order))
    case EmptyId{}:
      Reason.applies(order, EmptyId{})
    case EmptyLines{}:
      Reason.applies(order, EmptyLines{})
    case TooManyLines{}:
      Reason.applies(order, TooManyLines{})
    case LineOutOfRange{}:
      Reason.applies(order, LineOutOfRange{})
    case NoteTooLong{}:
      Reason.applies(order, NoteTooLong{})
    case StampWentBack{}:
      False{}

# a submitted order that arrives with a broken invariant, as a decoded
# value from outside the cell can
def Submitted.flawed(s: Submitted) -> Type:
  Submitted{+order, total, _} = s
  Holds(Bool.not(Order.fits(order) && U32.is_eq(total, Order.total(order))))

# What the laws claim
# -------------------

# a submission lands in the submitted state with the draft's own order,
# priced, and the stamp it was given
def Submit.admits(d: Drafted, at: Stamp, r: Result<CellError, Submitted>) -> Type:
  match r:
    case Fail{_}:
      Empty
    case Done{s}:
      (Submitted.at_ok(s, at) & Submitted.keeps(d, s))

# a flawed draft is refused, naming a constraint it breaks
def Submit.refuses(d: Drafted, r: Result<CellError, Submitted>) -> Type:
  Drafted{order} = d
  match r:
    case Fail{e}:
      CellError{why} = e
      Holds(Reason.applies(order, why))
    case Done{_}:
      Empty

# a decision on a flawed submitted order is refused, naming what it breaks
def Approve.refuses(s: Submitted, r: Result<CellError, Approved>) -> Type:
  match r:
    case Fail{e}:
      CellError{why} = e
      Holds(Submitted.breaks(s, why))
    case Done{_}:
      Empty

def Reject.refuses(s: Submitted, r: Result<CellError, Rejected>) -> Type:
  match r:
    case Fail{e}:
      CellError{why} = e
      Holds(Submitted.breaks(s, why))
    case Done{_}:
      Empty

# a decision keeps the invariants and carries its submission forward
def Approve.holds(s: Submitted, r: Result<CellError, Approved>) -> Type:
  match r:
    case Fail{_}:
      Unit
    case Done{a}:
      (Approved.ok(a) & Approved.keeps(s, a))

def Reject.holds(s: Submitted, why: Reason, r: Result<CellError, Rejected>) -> Type:
  match r:
    case Fail{_}:
      Unit
    case Done{j}:
      (Rejected.ok(j) & Rejected.keeps(s, why, j))

# a decision is refused, as StampWentBack, exactly when its stamp precedes
# submission, and a successful decision records that stamp as its own
def Approve.gate(s: Submitted, at: Stamp, r: Result<CellError, Approved>) -> Type:
  match s:
    case Submitted{_, _, sat}:
      match r:
        case Fail{e}:
          (Holds(Bool.not(Stamp.le(sat, at))) & {e == CellError{StampWentBack{}} : CellError})
        case Done{a}:
          match a:
            case Approved{_, _, _, dec}:
              (Holds(Stamp.le(sat, at)) & {dec == at : Stamp})

def Reject.gate(s: Submitted, at: Stamp, r: Result<CellError, Rejected>) -> Type:
  match s:
    case Submitted{_, _, sat}:
      match r:
        case Fail{e}:
          (Holds(Bool.not(Stamp.le(sat, at))) & {e == CellError{StampWentBack{}} : CellError})
        case Done{j}:
          match j:
            case Rejected{_, _, dec, _}:
              (Holds(Stamp.le(sat, at)) & {dec == at : Stamp})
