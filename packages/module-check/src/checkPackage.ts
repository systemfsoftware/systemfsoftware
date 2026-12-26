import { basename, join, relative, resolve, sep } from 'node:path'
import type { ParsedSource } from './ast.js'
import type { ModuleModel } from './model.js'
import { Project } from './project.js'
import type { RuleContext } from './rule.js'
import { packageRules, rules } from './rules.js'
import { loadProjectConfig } from './tsconfig.js'
import type { CheckOptions, CheckResult, Finding } from './types.js'

const displayPath = (rootDir: string, path: string): string => {
  const rel = relative(rootDir, path)
  if (rel === '') return basename(path)
  if (rel.startsWith('..')) return basename(path)
  return rel.split(sep).join('/')
}

const sortAndDedupe = (findings: readonly Finding[]): readonly Finding[] => {
  const unique = new Map<string, Finding>()
  for (const finding of findings) {
    const key = [
      finding.file,
      String(finding.line),
      String(finding.column),
      finding.rule,
      finding.found,
      finding.fix,
    ].join('\0')
    if (!unique.has(key)) unique.set(key, finding)
  }
  return [...unique.values()].sort((left, right) =>
    left.file.localeCompare(right.file) ||
    left.line - right.line ||
    left.column - right.column ||
    left.rule.localeCompare(right.rule) ||
    left.found.localeCompare(right.found)
  )
}

/**
 * Reads the TypeScript source files of one package and reports every rule refusal.
 * It writes no file and reports only files of the package rooted at `rootDir`.
 */
export const checkPackage = (options: CheckOptions): CheckResult => {
  const rootDir = resolve(options.rootDir)
  const tsconfigPath = options.tsconfigPath === undefined
    ? join(rootDir, 'tsconfig.json')
    : resolve(rootDir, options.tsconfigPath)
  const configResult = loadProjectConfig(rootDir, tsconfigPath)
  if (!configResult.ok) {
    return {
      ok: false,
      files: 0,
      findings: [{
        file: displayPath(rootDir, tsconfigPath),
        line: 1,
        column: 1,
        rule: 'config',
        found: configResult.message,
        fix: 'run from a package whose type check has tsc installed and whose tsconfig.json is readable',
      }],
    }
  }
  const findings: Finding[] = []
  if (configResult.config.files.length === 0) {
    findings.push({
      file: displayPath(rootDir, tsconfigPath),
      line: 1,
      column: 1,
      rule: 'empty-corpus',
      found: 'the tsconfig source file list is empty',
      fix: 'add the package source files to the tsconfig include or files field',
    })
  }
  const contexts: RuleContext[] = []
  const parsed = new Map<string, ParsedSource>()
  let unread = false
  for (const program of configResult.config.programs) {
    const project = new Project(rootDir, program, parsed)
    const models: ModuleModel[] = []
    for (const file of program.files) {
      const loaded = project.loadModel(file)
      if (!loaded.ok) {
        const position = project.positionIn(file, loaded.offset ?? 0)
        findings.push({
          file: displayPath(rootDir, file),
          line: position.line,
          column: position.column,
          rule: 'unparseable-file',
          found: loaded.message,
          fix: 'make the file parse before running module-check',
        })
        unread = true
        continue
      }
      models.push(loaded.model)
    }
    const context = { project, files: models }
    contexts.push(context)
    for (const rule of rules) findings.push(...rule.check(context))
  }
  // A file that does not parse hides what it reads, so nothing can be said of the package as a whole.
  if (!unread) { for (const rule of packageRules) findings.push(...rule.check(contexts)) }
  const ordered = sortAndDedupe(findings)
  return { ok: ordered.length === 0, files: configResult.config.files.length, findings: ordered }
}
