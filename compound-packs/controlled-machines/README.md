# Controlled Machines

When a workflow becomes a `@systemfsoftware/effect-machine` state machine, what its decision and its ports may do, and who owns its lifetime, its services and its saved steps. Ordinary use cases stay plain Effect programs (effect-architecture pack). Work that adds or changes a machine must honor it.

Rules are top-level `.md` files with `title`, `applies_when` and `tags`, cited as `(pack: controlled-machines, <file>.md)`. Rule text is evidence that `ce-plan` and `ce-code-review` quote, not an enforcement contract. Subfolders are storage the resolver never reads.
