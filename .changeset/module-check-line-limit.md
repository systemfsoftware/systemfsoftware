---
"@systemfsoftware/module-check": minor
---

`module-check` now refuses a file with more than 400 lines of code (`[line-limit]`). A line counts when at least one token that is not a comment stands on it; blank lines and lines holding only a comment do not count. Every checked source file is covered, with no exemption by name, folder, kind or generated-code marker, and no option changes the limit. The finding gives the count and the limit and says to move one top-level declaration when the file holds several, to take the parts of a single declaration that stand on their own out of it, or to take the parts of a file without declarations that stand on their own out into files named for what they do, never into numbered parts.
