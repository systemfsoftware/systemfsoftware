---
"@systemfsoftware/effect-machine": minor
---

`Workflow.make` now requires a `name`, and `Workflow.decide(workflow, command)` runs the pure decision inside an Effect while recording `workflow.<name>.command_tag`, `.member_tags`, `.outcome` and `.result_class`, plus each class-declared labelled field under its own attribute key. A list answer records `list:<length>` as its outcome, and `Workflow.make` refuses labels on its event classes, at compile time or when it runs. It also throws for a list event whose class it cannot read (`Schema.suspend`, or a class rebuilt by `.annotate` or `.check`) and for a suspended whole answer. Repeated runs of the same decision name in one operation use ordinal keys through `.8` and write no labelled fields, with later runs counted in `workflow.<name>.omitted`. `Machine.work` records through the same path.
