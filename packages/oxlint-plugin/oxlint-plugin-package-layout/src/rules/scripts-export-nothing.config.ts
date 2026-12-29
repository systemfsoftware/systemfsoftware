export const meta = {
  type: 'problem',
  docs: {
    description: 'A file in a scripts/ folder is run, never imported, so it exports nothing.',
  },
  schema: [],
  messages: {
    scriptExports:
      '`{{file}}` is forbidden. Expected: a file in `scripts/` exports nothing because it is only run, never imported. Actual: `{{file}}` exports `{{names}}`. Fix: find importers with `git grep -n "{{stem}}"`; if there are none, delete the `export` keyword; if another file imports it, move the exported declaration out of `scripts/` and update its importers.',
  },
} as const
