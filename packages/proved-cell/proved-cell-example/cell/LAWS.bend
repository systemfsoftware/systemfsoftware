# The example cell's laws: a purchase-order lifecycle from draft to
# decision. The human states them; PROOF.bend must prove them.
#
# The state types make an illegal transition unrepresentable: approve and
# reject take Submitted, so a drafted or decided order cannot reach them.
# The laws below cover what the types cannot: which drafts are refused,
# what a transition preserves, and how the 64-bit stamp moves.

import Base
import ./main.bend as Cell
import ./SPEC.bend as Spec

# LAW: a well-formed draft always submits, and the submission keeps its
# order, prices it, and carries the stamp it was given.
law submit_admits:
  for d: Spec.Drafted
  for w: Spec.Drafted.ok(d)
  for at: Spec.Stamp
  Spec.Submit.admits(d, at, Cell.submit(d, at))

# LAW: a draft that breaks a constraint is refused with a reason it
# actually breaks, so no invalid order ever reaches the submitted state.
law submit_refuses:
  for d: Spec.Drafted
  for fw: Spec.Drafted.flawed(d)
  for at: Spec.Stamp
  Spec.Submit.refuses(d, Cell.submit(d, at))

# LAW: approving a well-formed submitted order keeps the lifecycle
# invariants: the order still fits its constraints and still prices to
# its total.
law approve_preserves:
  for s: Spec.Submitted
  for w: Spec.Submitted.ok(s)
  for at: Spec.Stamp
  Spec.Approve.holds(s, Cell.approve(s, at))

# LAW: rejecting a well-formed submitted order keeps its order and
# submission stamp intact and records the reason it was given.
law reject_preserves:
  for s: Spec.Submitted
  for w: Spec.Submitted.ok(s)
  for at: Spec.Stamp
  for why: Spec.Reason
  Spec.Reject.holds(s, why, Cell.reject(s, at, why))

# LAW: an approval is refused, as StampWentBack, exactly when its stamp
# precedes the submission's, and a successful approval records that stamp. So the
# decision clock never moves backwards.
law approve_gate:
  for s: Spec.Submitted
  for w: Spec.Submitted.ok(s)
  for at: Spec.Stamp
  Spec.Approve.gate(s, at, Cell.approve(s, at))

# LAW: the same gate for a rejection.
law reject_gate:
  for s: Spec.Submitted
  for w: Spec.Submitted.ok(s)
  for at: Spec.Stamp
  for why: Spec.Reason
  Spec.Reject.gate(s, at, Cell.reject(s, at, why))

# LAW: a submitted order that arrives with a broken invariant, as a value
# decoded from outside the cell can, is never approved; the refusal names
# what it breaks.
law approve_refuses_flawed:
  for s: Spec.Submitted
  for fw: Spec.Submitted.flawed(s)
  for at: Spec.Stamp
  Spec.Approve.refuses(s, Cell.approve(s, at))

# LAW: the same for a rejection.
law reject_refuses_flawed:
  for s: Spec.Submitted
  for fw: Spec.Submitted.flawed(s)
  for at: Spec.Stamp
  for why: Spec.Reason
  Spec.Reject.refuses(s, Cell.reject(s, at, why))
