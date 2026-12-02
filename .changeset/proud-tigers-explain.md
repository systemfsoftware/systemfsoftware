---
"@systemfsoftware/vitest": minor
---

A property that runs out of its test's time now fails with `PropertyOutOfTime` instead of Vitest's bare timeout. The failure names the tier, the draws made of that tier's budget, the time per draw and the `local` tier's budget beside it, and gives `PROPERTY_TIER` and `PROPERTY_SEED` values that rerun it at the same depth. A property stops itself at nine tenths of its test's timeout so its own failure is reported first; when Vitest's timer fires first, the same explanation replaces Vitest's message. No timeout or draw budget changes, and a stopped property always fails. `recordOfProperty` and `recordOfFile` take an optional `clock` (`DrawClock`) to count draws against.
