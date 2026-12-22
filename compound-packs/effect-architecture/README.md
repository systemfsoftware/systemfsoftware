# Effect Architecture

How a use case is written around pure decisions, where state, caches, live instances and the process runtime live, how adapters are named and load their drivers, and how layers are named and provided. It covers all Effect 4 code; workflows with timers, events, waits or deadlines also follow the controlled-machines pack. Work that adds or changes a use case, service, adapter, layer or module with state must honor it.

Rules are top-level `.md` files with `title`, `applies_when` and `tags`, cited as `(pack: effect-architecture, <file>.md)`. Rule text is evidence that `ce-plan` and `ce-code-review` quote, not an enforcement contract. Subfolders are storage the resolver never reads.
