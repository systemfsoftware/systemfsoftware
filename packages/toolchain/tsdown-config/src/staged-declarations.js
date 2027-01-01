/**
 * Splits one tsdown config into the code build and the declaration build that
 * `@systemfsoftware/api-extractor` reads. The extractor never rewrites its
 * input folder, so raw declarations go to `temp/declarations` and only the
 * files it writes reach `dist`.
 *
 * tsdown's loader imports it at config-load time, from the consumer's
 * node_modules once installed, so it stays plain JavaScript with its types in
 * `staged-declarations.d.ts`, and it imports nothing.
 *
 * @type {typeof import('./staged-declarations.js').stagedDeclarations}
 */
export const stagedDeclarations = (config) => [
  { ...config, dts: false },
  { ...config, dts: { dtsOnly: true }, exports: false, outDir: 'temp/declarations' },
]
