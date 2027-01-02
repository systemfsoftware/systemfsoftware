# Two texts compare equal exactly when they are the same text.

import Base

def true_is_empty(b: Bool) -> Type:
  match b:
    case True{}:
      Unit
    case False{}:
      Empty

def no(e: {True{} == False{} : Bool}) -> Empty:
  %e : true_is_empty(_)
  Unit{}

def no0(e: {False{} == True{} : Bool}) -> Empty:
  no(Equal.sym(Bool, False{}, True{}, e))

def bool_refl(b: Bool) -> {Bool.cmp(b, b) == EQ{} : Cmp}:
  match b:
    case True{}:
      {==}
    case False{}:
      {==}

def word_refl(n: Nat, +w: Word(n)) -> {Word.cmp(n, w, w) == EQ{} : Cmp}:
  match n:
    case 0n:
      {==}
    case 1n+p:
      match w:
        case WCon{+h, +t}:
          e = word_refl(p, t)
          %Equal.sym(Cmp, Word.cmp(p, t, t), EQ{}, e) : {Word.cmp.fin(h, h, _) == EQ{} : Cmp}
          bool_refl(h)

def eq_is_unit(c: Cmp) -> Type:
  match c:
    case LT{}:
      Empty
    case EQ{}:
      Unit
    case GT{}:
      Empty

def no_lt(e: {LT{} == EQ{} : Cmp}) -> Empty:
  %Equal.sym(Cmp, LT{}, EQ{}, e) : eq_is_unit(_)
  Unit{}

def no_gt(e: {GT{} == EQ{} : Cmp}) -> Empty:
  %Equal.sym(Cmp, GT{}, EQ{}, e) : eq_is_unit(_)
  Unit{}

def bool_sound(x: Bool, y: Bool, e: {Bool.cmp(x, y) == EQ{} : Cmp}) -> {x == y : Bool}:
  match x y:
    case False{} False{}:
      {==}
    case False{} True{}:
      Empty.absurd({False{} == True{} : Bool}, no_lt(e))
    case True{} False{}:
      Empty.absurd({True{} == False{} : Bool}, no_gt(e))
    case True{} True{}:
      {==}

def fin_tail(x: Bool, y: Bool, c: Cmp, e: {Word.cmp.fin(x, y, c) == EQ{} : Cmp}) -> {c == EQ{} : Cmp}:
  match c:
    case LT{}:
      e
    case EQ{}:
      {==}
    case GT{}:
      e

def fin_head(x: Bool, y: Bool, c: Cmp, e: {Word.cmp.fin(x, y, c) == EQ{} : Cmp}) -> {x == y : Bool}:
  match c:
    case LT{}:
      Empty.absurd({x == y : Bool}, no_lt(e))
    case EQ{}:
      bool_sound(x, y, e)
    case GT{}:
      Empty.absurd({x == y : Bool}, no_gt(e))

def word_sound(n: Nat, a: Word(n), b: Word(n), +e: {Word.cmp(n, a, b) == EQ{} : Cmp}) -> {a == b : Word(n)}:
  match n:
    case 0n:
      match a b:
        case WNil{} WNil{}:
          {==}
    case 1n++p:
      match a b:
        case WCon{+x, +s} WCon{+y, +t}:
          %fin_head(x, y, Word.cmp(p, s, t), e) : {WCon{x, s} == WCon{_, t} : Word(1n+p)}
          %word_sound(p, s, t, fin_tail(x, y, Word.cmp(p, s, t), e)) : {WCon{x, s} == WCon{x, _} : Word(1n+p)}
          {==}

def order_refl(+s: String) -> {String.order.go(s, s, EQ{}) == EQ{} : Cmp}:
  match s:
    case SNil{}:
      {==}
    case SCon{Chr{U32{+w}}, +t}:
      %Equal.sym(Cmp, Word.cmp(32n, w, w), EQ{}, word_refl(32n, w)) : {String.order.go(t, t, _) == EQ{} : Cmp}
      order_refl(t)

def order_first(a: String, b: String, c: Cmp, e: {String.order.go(a, b, c) == EQ{} : Cmp}) -> {c == EQ{} : Cmp}:
  match a b c:
    case _ _ EQ{}:
      {==}
    case SNil{} SNil{} LT{}:
      e
    case SNil{} SCon{h, t} LT{}:
      e
    case SCon{h, t} SNil{} LT{}:
      e
    case SCon{Chr{x}, s} SCon{Chr{y}, t} LT{}:
      e
    case SNil{} SNil{} GT{}:
      e
    case SNil{} SCon{h, t} GT{}:
      e
    case SCon{h, t} SNil{} GT{}:
      e
    case SCon{Chr{x}, s} SCon{Chr{y}, t} GT{}:
      e

def order_rest(-s: String, -t: String, -c: Cmp, first: {c == EQ{} : Cmp}, e: {String.order.go(s, t, c) == EQ{} : Cmp}) ->
  {String.order.go(s, t, EQ{}) == EQ{} : Cmp}:
  %first : {String.order.go(s, t, _) == EQ{} : Cmp}
  e

def order_sound(a: String, b: String, +e: {String.order.go(a, b, EQ{}) == EQ{} : Cmp}) -> {a == b : String}:
  match a b:
    case SNil{} SNil{}:
      {==}
    case SNil{} SCon{h, t}:
      Empty.absurd({SNil{} == SCon{h, t} : String}, no_lt(e))
    case SCon{h, t} SNil{}:
      Empty.absurd({SCon{h, t} == SNil{} : String}, no_gt(e))
    case SCon{Chr{U32{+x}}, +s} SCon{Chr{U32{+y}}, +t}:
      +first = order_first(s, t, Word.cmp(32n, x, y), e)
      %word_sound(32n, x, y, first) : {SCon{Chr{U32{x}}, s} == SCon{Chr{U32{_}}, t} : String}
      %order_sound(s, t, order_rest(s, t, Word.cmp(32n, x, y), first, e)) :
        {SCon{Chr{U32{x}}, s} == SCon{Chr{U32{x}}, _} : String}
      {==}

# What String.eq says, both ways.
def eq_refl(+s: String) -> {String.eq(s, s) == True{} : Bool}:
  %Equal.sym(Cmp, String.order.go(s, s, EQ{}), EQ{}, order_refl(s)) : {Cmp.is_eq(_) == True{} : Bool}
  {==}

def is_eq_sound(c: Cmp, e: {Cmp.is_eq(c) == True{} : Bool}) -> {c == EQ{} : Cmp}:
  match c:
    case LT{}:
      Empty.absurd({LT{} == EQ{} : Cmp}, no0(e))
    case EQ{}:
      {==}
    case GT{}:
      Empty.absurd({GT{} == EQ{} : Cmp}, no0(e))

def eq_sound(+a: String, +b: String, e: {String.eq(a, b) == True{} : Bool}) -> {a == b : String}:
  order_sound(a, b, is_eq_sound(String.order.go(a, b, EQ{}), e))

