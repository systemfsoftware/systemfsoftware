# The example cell: a purchase-order lifecycle implemented against SPEC.bend
# and proved in PROOF.bend.
#
# Every check that decides a step is passed to the step as an explicit Bool.
# A def cannot match a computed value in Bend, and the proofs need to split
# on each verdict, so the public steps compute the verdicts once, pass them
# on, and the proofs instantiate the same defs with a variable verdict and
# its equality to the computed one.

import Base
import ./SPEC.bend as Spec

# The verdicts an order's validity decomposes into, in the order the
# refusal reasons are chosen: a zero id, an empty line list, too many
# lines, a line out of range, then a note too long. Each names the
# positive predicate Spec.Reason.applies asks for.
def fits.expr(idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool) -> Bool:
  Bool.and(Bool.not(idz), Bool.and(Bool.and(Bool.not(empty), Bool.and(atmost, linesfit)), notefit))

# validate: the pipeline's first step. A failing verdict refuses the order
# with the reason that verdict breaks; otherwise it is checked.
def validate.v(+order: Spec.Order, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool) ->
  Result<Spec.CellError, Spec.Order>:
  match idz:
    case True{}:
      Fail{Spec.CellError{Spec.EmptyId{}}}
    case False{}:
      match empty:
        case True{}:
          Fail{Spec.CellError{Spec.EmptyLines{}}}
        case False{}:
          match atmost:
            case False{}:
              Fail{Spec.CellError{Spec.TooManyLines{}}}
            case True{}:
              match linesfit:
                case False{}:
                  Fail{Spec.CellError{Spec.LineOutOfRange{}}}
                case True{}:
                  match notefit:
                    case False{}:
                      Fail{Spec.CellError{Spec.NoteTooLong{}}}
                    case True{}:
                      Done{order}

# price: the order's price, which is the only total a submission may carry.
def price.v(+order: Spec.Order) -> U32:
  Spec.Order.total(order)

# transition: the checked and priced order becomes submitted at the given
# stamp.
def transition.v(+order: Spec.Order, at: Spec.Stamp) -> Spec.Submitted:
  Spec.Submitted{order, Spec.Order.total(order), at}

# submit: validate, price, transition. The validated order is handed to the
# next step as a parameter, since a check cannot match a computed Result.
def submit.step(r: Result<Spec.CellError, Spec.Order>, at: Spec.Stamp) ->
  Result<Spec.CellError, Spec.Submitted>:
  match r:
    case Fail{e}:
      Fail{e}
    case Done{order}:
      Done{transition.v(order, at)}

def submit.v(+d: Spec.Drafted, at: Spec.Stamp, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool) ->
  Result<Spec.CellError, Spec.Submitted>:
  Spec.Drafted{+order} = d
  submit.step(validate.v(order, idz, empty, atmost, linesfit, notefit), at)

def submit(+d: Spec.Drafted, at: Spec.Stamp) -> Result<Spec.CellError, Spec.Submitted>:
  Spec.Drafted{+order} = d
  Spec.Order{+id, +lines, +note} = order
  submit.v(Spec.Drafted{Spec.Order{id, lines, note}}, at,
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note))

# approve: check the submitted order's invariants before the stamp gate. A
# broken invariant is refused with the reason it breaks; only a well-formed
# order reaches the gate, which refuses a stamp that precedes submission.
def approve.v(+s: Spec.Submitted, at: Spec.Stamp, totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool) ->
  Result<Spec.CellError, Spec.Approved>:
  Spec.Submitted{+order, +total, +sat} = s
  match totalEq:
    case False{}:
      Fail{Spec.CellError{Spec.PriceMismatch{}}}
    case True{}:
      match idz:
        case True{}:
          Fail{Spec.CellError{Spec.EmptyId{}}}
        case False{}:
          match empty:
            case True{}:
              Fail{Spec.CellError{Spec.EmptyLines{}}}
            case False{}:
              match atmost:
                case False{}:
                  Fail{Spec.CellError{Spec.TooManyLines{}}}
                case True{}:
                  match linesfit:
                    case False{}:
                      Fail{Spec.CellError{Spec.LineOutOfRange{}}}
                    case True{}:
                      match notefit:
                        case False{}:
                          Fail{Spec.CellError{Spec.NoteTooLong{}}}
                        case True{}:
                          match stampOk:
                            case False{}:
                              Fail{Spec.CellError{Spec.StampWentBack{}}}
                            case True{}:
                              Done{Spec.Approved{order, total, sat, at}}

def approve(+s: Spec.Submitted, +at: Spec.Stamp) -> Result<Spec.CellError, Spec.Approved>:
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  approve.v(Spec.Submitted{order, total, sat}, at,
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, at))

# reject: the same invariants and gate, recording the reason it was given.
def reject.v(+s: Spec.Submitted, at: Spec.Stamp, why: Spec.Reason, totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool) ->
  Result<Spec.CellError, Spec.Rejected>:
  Spec.Submitted{+order, +total, +sat} = s
  match totalEq:
    case False{}:
      Fail{Spec.CellError{Spec.PriceMismatch{}}}
    case True{}:
      match idz:
        case True{}:
          Fail{Spec.CellError{Spec.EmptyId{}}}
        case False{}:
          match empty:
            case True{}:
              Fail{Spec.CellError{Spec.EmptyLines{}}}
            case False{}:
              match atmost:
                case False{}:
                  Fail{Spec.CellError{Spec.TooManyLines{}}}
                case True{}:
                  match linesfit:
                    case False{}:
                      Fail{Spec.CellError{Spec.LineOutOfRange{}}}
                    case True{}:
                      match notefit:
                        case False{}:
                          Fail{Spec.CellError{Spec.NoteTooLong{}}}
                        case True{}:
                          match stampOk:
                            case False{}:
                              Fail{Spec.CellError{Spec.StampWentBack{}}}
                            case True{}:
                              Done{Spec.Rejected{order, sat, at, why}}

def reject(+s: Spec.Submitted, +at: Spec.Stamp, why: Spec.Reason) -> Result<Spec.CellError, Spec.Rejected>:
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  reject.v(Spec.Submitted{order, total, sat}, at, why,
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, at))

def main() -> U32:
  0
