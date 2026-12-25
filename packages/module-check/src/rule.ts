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
