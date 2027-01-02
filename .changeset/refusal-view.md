---
'@systemfsoftware/effect-machine': patch
---

`Check.run` shows a rule the records that a refusal was decided on. When another command got in first, `before` held what that command left, so a rule such as "an account says it is not open only while it is not open" broke on a correct domain.
