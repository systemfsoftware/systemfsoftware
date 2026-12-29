export const meta = {
  type: 'problem',
  docs: {
    description:
      "A relative filesystem path stays inside the file's own package. A path built from import.meta.url, import.meta.dirname, __dirname, a path join or resolve, a file URL, or a template or concatenation anchored on one of them must not land outside the package that owns the file.",
  },
  schema: [],
  messages: {
    crossPackageRelativePath:
      '`{{specifier}}` is forbidden. Expected: a path inside the package that owns this file, or the sibling package named by its own import specifier. Actual: `{{specifier}}` resolves to `{{target}}`, outside the package. Fix: import the sibling package by its name (resolve one of its exports with `import.meta.resolve("package/file")`), or move the file you read into this package and resolve it from `import.meta.dirname`.',
  },
} as const
