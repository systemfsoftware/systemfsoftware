# Controlled Machines

Prescriptive rules for stateful workflows that need XState: elapsed time, waits, competing events and native snapshot restoration. Pure decisions stay in `Workflow.make`; effects stay in Effect; one-shot linear programs do not become machines.

Rules are top-level `.md` files with `title` and `applies_when`, cited as `(pack: controlled-machines, <file>.md)`.
