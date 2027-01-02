---
"@systemfsoftware/effect-machine": minor
---

`Lifecycle.make(…).guards({ Release: … })` says once what refuses a command in every state, such as who may send it. It runs before the cells. Without the guard, and with no cell that gives its error, the lifecycle does not compile.
