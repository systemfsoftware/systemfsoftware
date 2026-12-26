import type { ModuleModel } from './model.js'
import type { Project } from './project.js'
import type { Finding, RuleId } from './types.js'

export interface RuleContext {
  readonly project: Project
  readonly files: readonly ModuleModel[]
}

export interface Rule {
  readonly id: RuleId
  readonly check: (context: RuleContext) => readonly Finding[]
}

/** A rule over the whole package: every program at once, because a test program reads what a source program holds. */
export interface PackageRule {
  readonly id: RuleId
  readonly check: (programs: readonly RuleContext[]) => readonly Finding[]
}
