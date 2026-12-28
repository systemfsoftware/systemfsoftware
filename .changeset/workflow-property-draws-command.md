---
"@systemfsoftware/oxlint-plugin-test-discipline": major
---

New rule `workflow-property-draws-command`, on in `recommended`: an `it.prop` whose subject is a workflow must draw exactly the class that workflow declares as its `command`. A struct, literal set, check or other schema written in the test is reported, and so is a second drawn value. Draw `of: [Command]`, and put a constraint every command obeys on the command schema in the source.
