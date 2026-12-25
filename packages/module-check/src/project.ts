import { readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { loadSourceModel, type ModelLoad, type ModelLoader } from './model.js'
import { lineStartsOf, type Position, positionAt } from './position.js'
import { Resolver } from './resolve.js'
import type { ProjectConfig } from './tsconfig.js'

export class Project implements ModelLoader {
  readonly resolver: Resolver
  readonly rootDir: string
  readonly tsconfigPath: string
  readonly files: readonly string[]
  private readonly models = new Map<string, ModelLoad>()
  private readonly fallbackLineStarts = new Map<string, readonly number[]>()

  constructor(config: ProjectConfig) {
    this.rootDir = config.rootDir
    this.tsconfigPath = config.tsconfigPath
    this.files = config.files
    this.resolver = new Resolver(config.rootDir, config.paths, config.customConditions)
  }

  loadModel(file: string): ModelLoad {
    const key = resolve(file)
    const cached = this.models.get(key)
    if (cached !== undefined) return cached
    const loaded = loadSourceModel(key, this)
    this.models.set(key, loaded)
    return loaded
  }

  relativeOf(file: string): string {
    const rel = relative(this.rootDir, file)
    return rel.split(sep).join('/')
  }

  positionIn(file: string, offset: number): Position {
    const key = resolve(file)
    const loaded = this.models.get(key)
    if (loaded?.ok === true) return loaded.model.positionAt(offset)
    let starts = this.fallbackLineStarts.get(key)
    if (starts === undefined) {
      let text = ''
      try {
        text = readFileSync(key, 'utf8')
      } catch {
        text = ''
      }
      starts = lineStartsOf(text)
      this.fallbackLineStarts.set(key, starts)
    }
    return positionAt(starts, offset)
  }
}
