# The example cell's case stream: a pure Bend generator over SPEC.bend's types
# that prints one record per case for the three-engine differential. Every value
# is drawn from a seeded U32 generator, plus explicit boundary vectors, so no
# host code and no TypeScript generates a case.
#
# Each record is three tab-separated fields: the export name, the argument array
# (compact JSON) and the native output (compact, sorted-key JSON). Notes use only
# a-d, so nothing needs escaping.

import Base
import ./main.bend as Cell
import ./SPEC.bend as Spec

# a linear congruential step: (1664525 * s + 1013904223) mod 2^32
def next(+s: U32) -> U32:
  (s * 1664525 + 1013904223 : U32)

# a value derived from a case index and a salt, so generators need no seed thread
def hash(+i: U32, salt: U32) -> U32:
  +s0 = (i * 2654435761 + salt : U32)
  s1 = next(s0)
  s2 = next(s1)
  next(s2)

# JSON
# ----

def enc.u32(x: U32) -> String:
  Nat.show(U32.to_nat(x))

def enc.str(s: String) -> String:
  "\"" ++ s ++ "\""

def enc.line(l: Spec.Line) -> String:
  Spec.Line{sku, qty, unit} = l
  "{\"$\":\"Line\",\"qty\":" ++ enc.u32(qty) ++ ",\"sku\":" ++ enc.u32(sku) ++ ",\"unit\":" ++ enc.u32(unit) ++ "}"

def enc.lines(xs: List<&2, Spec.Line>) -> String:
  match xs:
    case Nil{}:
      "{\"$\":\"Nil\"}"
    case h <> t:
      "{\"$\":\"Con\",\"head\":" ++ enc.line(h) ++ ",\"tail\":" ++ enc.lines(t) ++ "}"

def enc.order(o: Spec.Order) -> String:
  Spec.Order{id, lines, note} = o
  "{\"$\":\"Order\",\"id\":" ++ enc.u32(id) ++ ",\"lines\":" ++ enc.lines(lines) ++ ",\"note\":" ++ enc.str(note) ++ "}"

def enc.stamp(s: Spec.Stamp) -> String:
  Spec.Stamp{hi, lo} = s
  "{\"$\":\"Stamp\",\"hi\":" ++ enc.u32(hi) ++ ",\"lo\":" ++ enc.u32(lo) ++ "}"

def enc.reason(r: Spec.Reason) -> String:
  match r:
    case Spec.EmptyId{}:
      "{\"$\":\"EmptyId\"}"
    case Spec.EmptyLines{}:
      "{\"$\":\"EmptyLines\"}"
    case Spec.TooManyLines{}:
      "{\"$\":\"TooManyLines\"}"
    case Spec.LineOutOfRange{}:
      "{\"$\":\"LineOutOfRange\"}"
    case Spec.NoteTooLong{}:
      "{\"$\":\"NoteTooLong\"}"
    case Spec.StampWentBack{}:
      "{\"$\":\"StampWentBack\"}"
    case Spec.PriceMismatch{}:
      "{\"$\":\"PriceMismatch\"}"

def enc.cerr(e: Spec.CellError) -> String:
  Spec.CellError{reason} = e
  "{\"$\":\"CellError\",\"reason\":" ++ enc.reason(reason) ++ "}"

def enc.submitted(s: Spec.Submitted) -> String:
  Spec.Submitted{order, total, at} = s
  "{\"$\":\"Submitted\",\"at\":" ++ enc.stamp(at) ++ ",\"order\":" ++ enc.order(order) ++ ",\"total\":" ++ enc.u32(total) ++ "}"

def enc.approved(a: Spec.Approved) -> String:
  Spec.Approved{order, total, submitted_at, decided_at} = a
  "{\"$\":\"Approved\",\"decided_at\":" ++ enc.stamp(decided_at) ++ ",\"order\":" ++ enc.order(order) ++ ",\"submitted_at\":" ++ enc.stamp(submitted_at) ++ ",\"total\":" ++ enc.u32(total) ++ "}"

def enc.rejected(j: Spec.Rejected) -> String:
  Spec.Rejected{order, submitted_at, decided_at, reason} = j
  "{\"$\":\"Rejected\",\"decided_at\":" ++ enc.stamp(decided_at) ++ ",\"order\":" ++ enc.order(order) ++ ",\"reason\":" ++ enc.reason(reason) ++ ",\"submitted_at\":" ++ enc.stamp(submitted_at) ++ "}"

# argument arrays
# ---------------

def args.submit(d: Spec.Drafted, at: Spec.Stamp) -> String:
  Spec.Drafted{order} = d
  "[" ++ "{\"$\":\"Drafted\",\"order\":" ++ enc.order(order) ++ "}" ++ "," ++ enc.stamp(at) ++ "]"

def args.approve(s: Spec.Submitted, at: Spec.Stamp) -> String:
  "[" ++ enc.submitted(s) ++ "," ++ enc.stamp(at) ++ "]"

def args.reject(s: Spec.Submitted, at: Spec.Stamp, why: Spec.Reason) -> String:
  "[" ++ enc.submitted(s) ++ "," ++ enc.stamp(at) ++ "," ++ enc.reason(why) ++ "]"

# native result encoders
# ----------------------

def res.submit(r: Result<Spec.CellError, Spec.Submitted>) -> String:
  match r:
    case Fail{e}:
      "{\"$\":\"Fail\",\"error\":" ++ enc.cerr(e) ++ "}"
    case Done{v}:
      "{\"$\":\"Done\",\"value\":" ++ enc.submitted(v) ++ "}"

def res.approve(r: Result<Spec.CellError, Spec.Approved>) -> String:
  match r:
    case Fail{e}:
      "{\"$\":\"Fail\",\"error\":" ++ enc.cerr(e) ++ "}"
    case Done{v}:
      "{\"$\":\"Done\",\"value\":" ++ enc.approved(v) ++ "}"

def res.reject(r: Result<Spec.CellError, Spec.Rejected>) -> String:
  match r:
    case Fail{e}:
      "{\"$\":\"Fail\",\"error\":" ++ enc.cerr(e) ++ "}"
    case Done{v}:
      "{\"$\":\"Done\",\"value\":" ++ enc.rejected(v) ++ "}"

# whole records
# -------------

def record.submit(+d: Spec.Drafted, +at: Spec.Stamp) -> String:
  "submit\t" ++ args.submit(d, at) ++ "\t" ++ res.submit(Cell.submit(d, at))

def record.approve(+s: Spec.Submitted, +at: Spec.Stamp) -> String:
  "approve\t" ++ args.approve(s, at) ++ "\t" ++ res.approve(Cell.approve(s, at))

def record.reject(+s: Spec.Submitted, +at: Spec.Stamp, +why: Spec.Reason) -> String:
  "reject\t" ++ args.reject(s, at, why) ++ "\t" ++ res.reject(Cell.reject(s, at, why))

# generators
# ----------

def pick.char(is0: Bool, is1: Bool, is2: Bool) -> String:
  match is0:
    case True{}:
      "a"
    case False{}:
      match is1:
        case True{}:
          "b"
        case False{}:
          match is2:
            case True{}:
              "c"
            case False{}:
              "d"

def note.char(+x: U32) -> String:
  pick.char(U32.is_eq(U32.mod(x, 4), 0), U32.is_eq(U32.mod(x, 4), 1), U32.is_eq(U32.mod(x, 4), 2))

def mk.note(len: Nat, +k: U32, +i: U32) -> String:
  match len:
    case 0n:
      ""
    case 1n+p:
      +nk = (k + 1 : U32)
      note.char(hash(i, k)) ++ mk.note(p, nk, i)

def mk.lines(j: Nat, +k: U32, +i: U32) -> List<&2, Spec.Line>:
  match j:
    case 0n:
      Nil{}
    case 1n+p:
      +tri = (k * 3 : U32)
      +t0 = (tri + 0 : U32)
      +t1 = (tri + 1 : U32)
      +t2 = (tri + 2 : U32)
      +nk = (k + 1 : U32)
      Spec.Line{U32.mod(hash(i, t0), 5), U32.mod(hash(i, t1), 100), U32.mod(hash(i, t2), 1000001)}
        <> mk.lines(p, nk, i)

def mk.order(+i: U32) -> Spec.Order:
  Spec.Order{U32.mod(hash(i, 901), 4), mk.lines(U32.to_nat(U32.mod(hash(i, 900), 9)), 0, i), mk.note(U32.to_nat(U32.mod(hash(i, 902), 65)), 0, i)}

def mk.stamp(+i: U32) -> Spec.Stamp:
  Spec.Stamp{hash(i, 910), hash(i, 911)}

def mk.drafted(+i: U32) -> Spec.Drafted:
  Spec.Drafted{mk.order(i)}

def pick.total(isZero: Bool, order: Spec.Order) -> U32:
  match isZero:
    case True{}:
      (Spec.Order.total(order) + 1 : U32)
    case False{}:
      Spec.Order.total(order)

def mk.submitted(+i: U32) -> Spec.Submitted:
  +order = mk.order(i)
  Spec.Submitted{order, pick.total(U32.is_eq(U32.mod(hash(i, 920), 4), 0), order), mk.stamp(i)}

def pick.reason(c0: Bool, c1: Bool, c2: Bool, c3: Bool, c4: Bool, c5: Bool) -> Spec.Reason:
  match c0:
    case True{}:
      Spec.PriceMismatch{}
    case False{}:
      match c1:
        case True{}:
          Spec.StampWentBack{}
        case False{}:
          match c2:
            case True{}:
              Spec.NoteTooLong{}
            case False{}:
              match c3:
                case True{}:
                  Spec.LineOutOfRange{}
                case False{}:
                  match c4:
                    case True{}:
                      Spec.TooManyLines{}
                    case False{}:
                      match c5:
                        case True{}:
                          Spec.EmptyLines{}
                        case False{}:
                          Spec.EmptyId{}

def mk.reason(+i: U32) -> Spec.Reason:
  +s = hash(i, 930)
  pick.reason(U32.is_eq(U32.mod(s, 7), 0), U32.is_eq(U32.mod(s, 7), 1), U32.is_eq(U32.mod(s, 7), 2), U32.is_eq(U32.mod(s, 7), 3), U32.is_eq(U32.mod(s, 7), 4), U32.is_eq(U32.mod(s, 7), 5))

# seeded case loops
# -----------------

def emit.submit(n: Nat, +i: U32, acc: String) -> String:
  match n:
    case 0n:
      acc
    case 1n+p:
      +ni = (i + 1 : U32)
      emit.submit(p, ni, acc ++ record.submit(mk.drafted(i), mk.stamp(i)) ++ "\n")

def emit.approve(n: Nat, +i: U32, acc: String) -> String:
  match n:
    case 0n:
      acc
    case 1n+p:
      +ni = (i + 1 : U32)
      emit.approve(p, ni, acc ++ record.approve(mk.submitted(i), mk.stamp(i)) ++ "\n")

def emit.reject(n: Nat, +i: U32, acc: String) -> String:
  match n:
    case 0n:
      acc
    case 1n+p:
      +ni = (i + 1 : U32)
      emit.reject(p, ni, acc ++ record.reject(mk.submitted(i), mk.stamp(i), mk.reason(i)) ++ "\n")

# boundary vectors
# ----------------

def one.line(sku: U32, qty: U32, unit: U32) -> Spec.Line:
  Spec.Line{sku, qty, unit}

def single(l: Spec.Line) -> List<&2, Spec.Line>:
  [l]

def good.lines() -> List<&2, Spec.Line>:
  single(one.line(5, 1, 1000))

def repeat.line(n: Nat, +l: Spec.Line) -> List<&2, Spec.Line>:
  match n:
    case 0n:
      Nil{}
    case 1n+p:
      l <> repeat.line(p, l)

def drafted.of(id: U32, lines: List<&2, Spec.Line>, note: String) -> Spec.Drafted:
  Spec.Drafted{Spec.Order{id, lines, note}}

def submitted.of(id: U32, lines: List<&2, Spec.Line>, note: String, total: U32, at: Spec.Stamp) -> Spec.Submitted:
  Spec.Submitted{Spec.Order{id, lines, note}, total, at}

def stamp.of(hi: U32, lo: U32) -> Spec.Stamp:
  Spec.Stamp{hi, lo}

def boundary() -> String:
  +s0 = stamp.of(0, 0)
  +sMax = stamp.of(4294967295, 4294967295)
  +sBig = stamp.of(2097152, 1)
  +sLate = stamp.of(2097152, 2)
  record.submit(drafted.of(7, good.lines(), "ab"), s0) ++ "\n"
    ++ record.submit(drafted.of(0, good.lines(), "ab"), s0) ++ "\n"
    ++ record.submit(drafted.of(7, Nil{}, "ab"), s0) ++ "\n"
    ++ record.submit(drafted.of(7, repeat.line(9n, one.line(5, 2, 1000)), "ab"), s0) ++ "\n"
    ++ record.submit(drafted.of(7, repeat.line(8n, one.line(5, 2, 1000)), "ab"), sMax) ++ "\n"
    ++ record.submit(drafted.of(7, good.lines(), ""), sBig) ++ "\n"
    ++ record.submit(drafted.of(7, good.lines(), "aaaabbbbccccddddaaaabbbbccccddddaaaabbbbccccddddaaaabbbbccccdddd"), sBig) ++ "\n"
    ++ record.submit(drafted.of(7, good.lines(), "aaaabbbbccccddddaaaabbbbccccddddaaaabbbbccccddddaaaabbbbccccdddda"), s0) ++ "\n"
    ++ record.submit(drafted.of(4294967295, single(one.line(4294967295, 99, 1000000)), "z"), s0) ++ "\n"
    ++ record.submit(drafted.of(7, single(one.line(5, 1, 4294967295)), "ab"), s0) ++ "\n"
    ++ record.approve(submitted.of(7, good.lines(), "ab", 1000, s0), sLate) ++ "\n"
    ++ record.approve(submitted.of(7, good.lines(), "ab", 1000, sLate), s0) ++ "\n"
    ++ record.approve(submitted.of(7, good.lines(), "ab", 1000, s0), s0) ++ "\n"
    ++ record.approve(submitted.of(7, good.lines(), "ab", 999, s0), sLate) ++ "\n"
    ++ record.reject(submitted.of(7, good.lines(), "ab", 1000, s0), sLate, Spec.TooManyLines{}) ++ "\n"

def main() -> IO(Unit):
  do IO<Unit>:
    IO.print(boundary() ++ emit.submit(400n, 1, "") ++ emit.approve(400n, 100000, "") ++ emit.reject(400n, 200000, ""))
