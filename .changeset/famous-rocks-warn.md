---
"@systemfsoftware/effect-schema-vite": patch
---

The generated schema law suite is no longer replayed from Vitest's file-system module cache, so renaming or removing a schema no longer fails the next run with a stale import.
