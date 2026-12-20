---
'@systemfsoftware/vitest-config': minor
---

An agent run (`AGENT` set) now sets `sinceLastRun: true` on the root test block, so it reruns only the tests whose loaded files changed since their last run. A CI or local run still runs every test, and a `sinceLastRun` the config sets itself is kept.
