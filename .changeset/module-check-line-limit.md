---
"@systemfsoftware/module-check": minor
---

`module-check` now refuses a file with more than 300 lines of code (`[line-limit]`). A line counts when at least one token that is not a comment stands on it; blank lines and lines holding only a comment do not count. Every checked source file is covered, with no exemption by name, folder, kind or generated-code marker, and no option changes the limit. The finding gives the count and the limit and says to move one thing the file holds, with its own exports, to a file named for it.
