import Base
import ./main.bend as Cell
import ./SPEC.bend as Spec
import ./LAWS.bend as Laws

# Reflection lemmas: the checker's equality on a variable is neutral, so the
# Bool verdicts are quantified as parameters and their equalities to the
# computed terms are carried explicitly.

def fits_of(+o: Spec.Order, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool,
  w: Spec.Holds(Cell.fits.expr(idz, empty, atmost, linesfit, notefit)),
  h: {Cell.fits.expr(idz, empty, atmost, linesfit, notefit) == Spec.Order.fits(o) : Bool}) ->
  Spec.Order.ok(o):
  %h : Spec.Holds(_)
  w

def admits.v(+o: Spec.Order, at: Spec.Stamp, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool,
  w: Spec.Holds(Cell.fits.expr(idz, empty, atmost, linesfit, notefit)),
  h: {Cell.fits.expr(idz, empty, atmost, linesfit, notefit) == Spec.Order.fits(o) : Bool}) ->
  Spec.Submit.admits(Spec.Drafted{o}, at, Cell.submit.v(Spec.Drafted{o}, at, idz, empty, atmost, linesfit, notefit)):
  match idz:
    case True{}:
      match w:
    case False{}:
      match empty:
        case True{}:
          match w:
        case False{}:
          match atmost:
            case False{}:
              match w:
            case True{}:
              match linesfit:
                case False{}:
                  match w:
                case True{}:
                  match notefit:
                    case False{}:
                      match w:
                    case True{}:
                      wo = fits_of(o, False{}, False{}, True{}, True{}, True{}, w, h)
                      (((wo, {==}), {==}), {==})

def Laws.submit_admits(d, w, at):
  Spec.Drafted{+order} = d
  Spec.Order{+id, +lines, +note} = order
  admits.v(order, at,
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    w, {==})

def refuses.v(+id: U32, +lines: List<&2, Spec.Line>, +note: String, at: Spec.Stamp,
  idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool,
  fw: Spec.Holds(Bool.not(Cell.fits.expr(idz, empty, atmost, linesfit, notefit))),
  hidz: {idz == U32.is_eq(id, 0) : Bool},
  hempty: {empty == Spec.Lines.empty(lines) : Bool},
  hatmost: {atmost == Spec.Lines.at_most(Spec.Cap.Lines(), lines) : Bool},
  hlinesfit: {linesfit == Spec.Lines.fits(lines) : Bool},
  hnotefit: {notefit == Spec.Note.fits(note) : Bool}) ->
  Spec.Submit.refuses(Spec.Drafted{Spec.Order{id, lines, note}},
    Cell.submit.v(Spec.Drafted{Spec.Order{id, lines, note}}, at, idz, empty, atmost, linesfit, notefit)):
  match idz:
    case True{}:
      %hidz : Spec.Holds(_)
      Unit{}
    case False{}:
      match empty:
        case True{}:
          %hempty : Spec.Holds(_)
          Unit{}
        case False{}:
          match atmost:
            case False{}:
              %hatmost : Spec.Holds(Bool.not(_))
              Unit{}
            case True{}:
              match linesfit:
                case False{}:
                  %hlinesfit : Spec.Holds(Bool.not(_))
                  Unit{}
                case True{}:
                  match notefit:
                    case False{}:
                      %hnotefit : Spec.Holds(Bool.not(_))
                      Unit{}
                    case True{}:
                      match fw:

def Laws.submit_refuses(d, fw, at):
  Spec.Drafted{+order} = d
  Spec.Order{+id, +lines, +note} = order
  refuses.v(id, lines, note, at,
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    fw, {==}, {==}, {==}, {==}, {==})

def holds.v(+s: Spec.Submitted, at: Spec.Stamp, totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  w: Spec.Submitted.ok(s)) ->
  Spec.Approve.holds(s, Cell.approve.v(s, at, totalEq, idz, empty, atmost, linesfit, notefit, stampOk)):
  Spec.Submitted{+order, +total, +sat} = s
  match totalEq:
    case False{}:
      Unit{}
    case True{}:
      match idz:
        case True{}:
          Unit{}
        case False{}:
          match empty:
            case True{}:
              Unit{}
            case False{}:
              match atmost:
                case False{}:
                  Unit{}
                case True{}:
                  match linesfit:
                    case False{}:
                      Unit{}
                    case True{}:
                      match notefit:
                        case False{}:
                          Unit{}
                        case True{}:
                          match stampOk:
                            case False{}:
                              Unit{}
                            case True{}:
                              (w, ({==}, ({==}, {==})))

def Laws.approve_preserves(s, w, at):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  holds.v(Spec.Submitted{order, total, sat}, Spec.Stamp{hi, lo},
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    w)

def reject.holds.v(+s: Spec.Submitted, at: Spec.Stamp, why: Spec.Reason, totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  w: Spec.Submitted.ok(s)) ->
  Spec.Reject.holds(s, why, Cell.reject.v(s, at, why, totalEq, idz, empty, atmost, linesfit, notefit, stampOk)):
  Spec.Submitted{+order, +total, +sat} = s
  match totalEq:
    case False{}:
      Unit{}
    case True{}:
      match idz:
        case True{}:
          Unit{}
        case False{}:
          match empty:
            case True{}:
              Unit{}
            case False{}:
              match atmost:
                case False{}:
                  Unit{}
                case True{}:
                  match linesfit:
                    case False{}:
                      Unit{}
                    case True{}:
                      match notefit:
                        case False{}:
                          Unit{}
                        case True{}:
                          match stampOk:
                            case False{}:
                              Unit{}
                            case True{}:
                              (wo, wp) = w
                              (wo, ({==}, ({==}, {==})))

def Laws.reject_preserves(s, w, at, why):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  reject.holds.v(Spec.Submitted{order, total, sat}, Spec.Stamp{hi, lo}, why,
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    w)

# U32 equality reflexivity, which Price.ok needs to make the total verdict
# True. U32.cmp goes through Base's Word.cmp, so the induction is over the
# 32-bit word.

def bool.cmp_refl(a: Bool) -> {Bool.cmp(a, a) == EQ{} : Cmp}:
  match a:
    case True{}:
      {==}
    case False{}:
      {==}

def word.cmp_refl(n: Nat, w: Word(n)) -> {Word.cmp(n, w, w) == EQ{} : Cmp}:
  match n:
    case 0n:
      match w:
        case WNil{}:
          {==}
    case 1n+p:
      match w:
        case WCon{b, t}:
          %Equal.sym(Cmp, Word.cmp(p, t, t), EQ{}, word.cmp_refl(p, t)) : {Word.cmp.fin(b, b, _) == EQ{} : Cmp}
          %Equal.sym(Cmp, Bool.cmp(b, b), EQ{}, bool.cmp_refl(b)) : {_ == EQ{} : Cmp}
          {==}

def u32.eq_refl(x: U32) -> {U32.is_eq(x, x) == True{} : Bool}:
  U32{d} = x
  %Equal.sym(Cmp, Word.cmp(32n, d, d), EQ{}, word.cmp_refl(32n, d)) : {Cmp.is_eq(_) == True{} : Bool}
  {==}

def total.true(+total: U32, +actual: U32, h: {total == actual : U32}) ->
  {U32.is_eq(total, actual) == True{} : Bool}:
  %Equal.sym(U32, total, actual, h) : {U32.is_eq(_, actual) == True{} : Bool}
  u32.eq_refl(actual)

# wo transported from Order.fits to the explicit fits expression.
def holds.expr(+o: Spec.Order, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool,
  h: {Spec.Order.fits(o) == Cell.fits.expr(idz, empty, atmost, linesfit, notefit) : Bool},
  wo: Spec.Order.ok(o)) ->
  Spec.Holds(Cell.fits.expr(idz, empty, atmost, linesfit, notefit)):
  %h : Spec.Holds(_)
  wo

def ok.parts(+order: Spec.Order, +total: U32, sat: Spec.Stamp,
  w: Spec.Submitted.ok(Spec.Submitted{order, total, sat})) ->
  (Spec.Order.ok(order) & Spec.Price.ok(order, total)):
  w

def ok.wo(+order: Spec.Order, +total: U32,
  p: (Spec.Order.ok(order) & Spec.Price.ok(order, total))) -> Spec.Order.ok(order):
  (wo, wp) = p
  wo

def ok.price.of(+order: Spec.Order, +total: U32,
  p: (Spec.Order.ok(order) & Spec.Price.ok(order, total))) -> Spec.Price.ok(order, total):
  (wo, wp) = p
  wp

def stamp.not(+sat: Spec.Stamp, +at: Spec.Stamp,
  k: {False{} == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Holds(Bool.not(Spec.Stamp.le(sat, at))):
  %k : Spec.Holds(Bool.not(_))
  Unit{}

def stamp.yes(+sat: Spec.Stamp, +at: Spec.Stamp,
  k: {True{} == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Holds(Spec.Stamp.le(sat, at)):
  %k : Spec.Holds(_)
  Unit{}

# The gate with totalEq already reduced to True. A well-formed order cannot
# reach the invariant refusals, so those branches are closed by the
# presentability of wo at the split verdicts.
def gate.approve.true(+order: Spec.Order, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp,
  idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  wo: Spec.Order.ok(order),
  kfits: {Spec.Order.fits(order) == Cell.fits.expr(idz, empty, atmost, linesfit, notefit) : Bool},
  kstamp: {stampOk == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
    Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, idz, empty, atmost, linesfit, notefit, stampOk)):
  match idz:
    case True{}:
      Empty.absurd(Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
        Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, True{}, empty, atmost, linesfit, notefit, stampOk)),
        holds.expr(order, True{}, empty, atmost, linesfit, notefit, kfits, wo))
    case False{}:
      match empty:
        case True{}:
          Empty.absurd(Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
            Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, False{}, True{}, atmost, linesfit, notefit, stampOk)),
            holds.expr(order, False{}, True{}, atmost, linesfit, notefit, kfits, wo))
        case False{}:
          match atmost:
            case False{}:
              Empty.absurd(Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
                Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, False{}, False{}, False{}, linesfit, notefit, stampOk)),
                holds.expr(order, False{}, False{}, False{}, linesfit, notefit, kfits, wo))
            case True{}:
              match linesfit:
                case False{}:
                  Empty.absurd(Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
                    Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, False{}, False{}, True{}, False{}, notefit, stampOk)),
                    holds.expr(order, False{}, False{}, True{}, False{}, notefit, kfits, wo))
                case True{}:
                  match notefit:
                    case False{}:
                      Empty.absurd(Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
                        Cell.approve.v(Spec.Submitted{order, total, sat}, at, True{}, False{}, False{}, True{}, True{}, False{}, stampOk)),
                        holds.expr(order, False{}, False{}, True{}, True{}, False{}, kfits, wo))
                    case True{}:
                      match stampOk:
                        case False{}:
                          (stamp.not(sat, at, kstamp), {==})
                        case True{}:
                          (stamp.yes(sat, at, kstamp), {==})

def gate.approve.all(+order: Spec.Order, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp,
  idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  w: Spec.Submitted.ok(Spec.Submitted{order, total, sat}),
  kfits: {Spec.Order.fits(order) == Cell.fits.expr(idz, empty, atmost, linesfit, notefit) : Bool},
  kstamp: {stampOk == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
    Cell.approve.v(Spec.Submitted{order, total, sat}, at, U32.is_eq(total, Spec.Order.total(order)), idz, empty, atmost, linesfit, notefit, stampOk)):
  (wo, wp) = w
  tt = total.true(total, Spec.Order.total(order), wp)
  %Equal.sym(Bool, U32.is_eq(total, Spec.Order.total(order)), True{}, tt) :
    Spec.Approve.gate(Spec.Submitted{order, total, sat}, at,
      Cell.approve.v(Spec.Submitted{order, total, sat}, at, _, idz, empty, atmost, linesfit, notefit, stampOk))
  gate.approve.true(order, total, sat, at, idz, empty, atmost, linesfit, notefit, stampOk,
    wo, kfits, kstamp)

def Laws.approve_gate(s, w, at):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  gate.approve.all(order, total, sat, Spec.Stamp{hi, lo},
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    w, {==}, {==})

def gate.reject.true(+order: Spec.Order, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp, why: Spec.Reason,
  idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  wo: Spec.Order.ok(order),
  kfits: {Spec.Order.fits(order) == Cell.fits.expr(idz, empty, atmost, linesfit, notefit) : Bool},
  kstamp: {stampOk == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
    Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, idz, empty, atmost, linesfit, notefit, stampOk)):
  match idz:
    case True{}:
      Empty.absurd(Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
        Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, True{}, empty, atmost, linesfit, notefit, stampOk)),
        holds.expr(order, True{}, empty, atmost, linesfit, notefit, kfits, wo))
    case False{}:
      match empty:
        case True{}:
          Empty.absurd(Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
            Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, False{}, True{}, atmost, linesfit, notefit, stampOk)),
            holds.expr(order, False{}, True{}, atmost, linesfit, notefit, kfits, wo))
        case False{}:
          match atmost:
            case False{}:
              Empty.absurd(Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
                Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, False{}, False{}, False{}, linesfit, notefit, stampOk)),
                holds.expr(order, False{}, False{}, False{}, linesfit, notefit, kfits, wo))
            case True{}:
              match linesfit:
                case False{}:
                  Empty.absurd(Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
                    Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, False{}, False{}, True{}, False{}, notefit, stampOk)),
                    holds.expr(order, False{}, False{}, True{}, False{}, notefit, kfits, wo))
                case True{}:
                  match notefit:
                    case False{}:
                      Empty.absurd(Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
                        Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, True{}, False{}, False{}, True{}, True{}, False{}, stampOk)),
                        holds.expr(order, False{}, False{}, True{}, True{}, False{}, kfits, wo))
                    case True{}:
                      match stampOk:
                        case False{}:
                          (stamp.not(sat, at, kstamp), {==})
                        case True{}:
                          (stamp.yes(sat, at, kstamp), {==})

def gate.reject.all(+order: Spec.Order, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp, why: Spec.Reason,
  idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  w: Spec.Submitted.ok(Spec.Submitted{order, total, sat}),
  kfits: {Spec.Order.fits(order) == Cell.fits.expr(idz, empty, atmost, linesfit, notefit) : Bool},
  kstamp: {stampOk == Spec.Stamp.le(sat, at) : Bool}) ->
  Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
    Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, U32.is_eq(total, Spec.Order.total(order)), idz, empty, atmost, linesfit, notefit, stampOk)):
  (wo, wp) = w
  tt = total.true(total, Spec.Order.total(order), wp)
  %Equal.sym(Bool, U32.is_eq(total, Spec.Order.total(order)), True{}, tt) :
    Spec.Reject.gate(Spec.Submitted{order, total, sat}, at,
      Cell.reject.v(Spec.Submitted{order, total, sat}, at, why, _, idz, empty, atmost, linesfit, notefit, stampOk))
  gate.reject.true(order, total, sat, at, why, idz, empty, atmost, linesfit, notefit, stampOk,
    wo, kfits, kstamp)

def Laws.reject_gate(s, w, at, why):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  gate.reject.all(order, total, sat, Spec.Stamp{hi, lo}, why,
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    w, {==}, {==})

def approve.refuses.v(+id: U32, +lines: List<&2, Spec.Line>, +note: String, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp,
  totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  fw: Spec.Holds(Bool.not(Bool.and(Cell.fits.expr(idz, empty, atmost, linesfit, notefit), totalEq))),
  ktotal: {totalEq == U32.is_eq(total, Spec.Order.total(Spec.Order{id, lines, note})) : Bool},
  hidz: {idz == U32.is_eq(id, 0) : Bool},
  hempty: {empty == Spec.Lines.empty(lines) : Bool},
  hatmost: {atmost == Spec.Lines.at_most(Spec.Cap.Lines(), lines) : Bool},
  hlinesfit: {linesfit == Spec.Lines.fits(lines) : Bool},
  hnotefit: {notefit == Spec.Note.fits(note) : Bool}) ->
  Spec.Approve.refuses(Spec.Submitted{Spec.Order{id, lines, note}, total, sat},
    Cell.approve.v(Spec.Submitted{Spec.Order{id, lines, note}, total, sat}, at, totalEq, idz, empty, atmost, linesfit, notefit, stampOk)):
  match totalEq:
    case False{}:
      %ktotal : Spec.Holds(Bool.not(_))
      Unit{}
    case True{}:
      match idz:
        case True{}:
          %hidz : Spec.Holds(_)
          Unit{}
        case False{}:
          match empty:
            case True{}:
              %hempty : Spec.Holds(_)
              Unit{}
            case False{}:
              match atmost:
                case False{}:
                  %hatmost : Spec.Holds(Bool.not(_))
                  Unit{}
                case True{}:
                  match linesfit:
                    case False{}:
                      %hlinesfit : Spec.Holds(Bool.not(_))
                      Unit{}
                    case True{}:
                      match notefit:
                        case False{}:
                          %hnotefit : Spec.Holds(Bool.not(_))
                          Unit{}
                        case True{}:
                          match fw:

def reject.refuses.v(+id: U32, +lines: List<&2, Spec.Line>, +note: String, +total: U32, +sat: Spec.Stamp, at: Spec.Stamp, why: Spec.Reason,
  totalEq: Bool, idz: Bool, empty: Bool, atmost: Bool, linesfit: Bool, notefit: Bool, stampOk: Bool,
  fw: Spec.Holds(Bool.not(Bool.and(Cell.fits.expr(idz, empty, atmost, linesfit, notefit), totalEq))),
  ktotal: {totalEq == U32.is_eq(total, Spec.Order.total(Spec.Order{id, lines, note})) : Bool},
  hidz: {idz == U32.is_eq(id, 0) : Bool},
  hempty: {empty == Spec.Lines.empty(lines) : Bool},
  hatmost: {atmost == Spec.Lines.at_most(Spec.Cap.Lines(), lines) : Bool},
  hlinesfit: {linesfit == Spec.Lines.fits(lines) : Bool},
  hnotefit: {notefit == Spec.Note.fits(note) : Bool}) ->
  Spec.Reject.refuses(Spec.Submitted{Spec.Order{id, lines, note}, total, sat},
    Cell.reject.v(Spec.Submitted{Spec.Order{id, lines, note}, total, sat}, at, why, totalEq, idz, empty, atmost, linesfit, notefit, stampOk)):
  match totalEq:
    case False{}:
      %ktotal : Spec.Holds(Bool.not(_))
      Unit{}
    case True{}:
      match idz:
        case True{}:
          %hidz : Spec.Holds(_)
          Unit{}
        case False{}:
          match empty:
            case True{}:
              %hempty : Spec.Holds(_)
              Unit{}
            case False{}:
              match atmost:
                case False{}:
                  %hatmost : Spec.Holds(Bool.not(_))
                  Unit{}
                case True{}:
                  match linesfit:
                    case False{}:
                      %hlinesfit : Spec.Holds(Bool.not(_))
                      Unit{}
                    case True{}:
                      match notefit:
                        case False{}:
                          %hnotefit : Spec.Holds(Bool.not(_))
                          Unit{}
                        case True{}:
                          match fw:

def Laws.approve_refuses_flawed(s, fw, at):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  approve.refuses.v(id, lines, note, total, sat, Spec.Stamp{hi, lo},
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    fw, {==}, {==}, {==}, {==}, {==}, {==})

def Laws.reject_refuses_flawed(s, fw, at, why):
  Spec.Submitted{+order, +total, +sat} = s
  Spec.Order{+id, +lines, +note} = order
  Spec.Stamp{+hi, +lo} = at
  reject.refuses.v(id, lines, note, total, sat, Spec.Stamp{hi, lo}, why,
    U32.is_eq(total, Spec.Order.total(order)),
    U32.is_eq(id, 0),
    Spec.Lines.empty(lines),
    Spec.Lines.at_most(Spec.Cap.Lines(), lines),
    Spec.Lines.fits(lines),
    Spec.Note.fits(note),
    Spec.Stamp.le(sat, Spec.Stamp{hi, lo}),
    fw, {==}, {==}, {==}, {==}, {==}, {==})
