---
"@systemfsoftware/effect-cell-types": major
---

Compose cells with pipe through read, decide, and terminal write stages. Supply exhaustive handlers with the workflow or command schema, and optionally run a command through a transaction store whose branded capability is shared by read and write while provider requirements remain visible at the composition root.

Migrate cell construction to `pipe(Sandwich.named(name), Sandwich.read(read), Sandwich.decide(workflow, handlers), Sandwich.write)`; for schema-only writers, use `Sandwich.decode(schema, handlers)`. Decision discovery and mutation membership now come from compiler markers and emitted ESM, not mandatory filename suffixes.
