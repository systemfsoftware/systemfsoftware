# @systemfsoftware/oxlint-plugin-cell-architecture

Oxlint rules for module structure, tag discipline and export hygiene.

## Rules

- `ban-classes`: require a sanctioned base or runtime constructor.
- `ban-error-string`: preserve error context rather than coercing errors to strings.
- `ban-unknown`: reject unexplained `unknown` outside the rule's type-level positions.
- `internal-export-jsdoc`: align internal-directory exports with `@internal` documentation.
- `medium-owns-no-recovery`: keep retry and recovery policy outside medium ports.
- `no-bodyless-status-assertion`: include the response body in failed status assertions.
- `no-direct-tag-access`: use sanctioned matching rather than direct tag reads.
- `no-either-tag-assertions`: assert complete Either values.

Each rule ships a RuleTester suite at `src/rules/__tests__/<rule>.test.ts`.
