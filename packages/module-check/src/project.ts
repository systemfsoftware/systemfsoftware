import { readFileSync } from 'node:fs'
import { relative, resolve, sep } from 'node:path'
import { type ParsedSource, parseSourceFile } from './ast.js'
import { type ModelLoad, type ModelLoader, modelOf } from './model.js'
import { lineStartsOf, type Position, positionAt } from './position.js'
import { Resolver } from './resolve.js'
import type { ResolutionOptions } from './tsconfig.js'

export class Project implements ModelLoader {
  readonly resolver: Resolver
  readonly rootDir: string
  private readonly models = new Map<string, ModelLoad>()
  private readonly fallbackLineStarts = new Map<string, readonly number[]>()

  private readonly parsed: Map<string, ParsedSource>

  /** `parsed` is shared by the programs of one check, so a file two of them list is parsed once. */
  constructor(rootDir: string, options: ResolutionOptions, parsed: Map<string, ParsedSource>) {
    this.parsed = parsed
    this.rootDir = rootDir
    this.resolver = new Resolver(rootDir, options)
  }

  loadModel(file: string): ModelLoad {
    const key = resolve(file)
    const cached = this.models.get(key)
    if (cached !== undefined) return cached
    const parsed = this.parsed.get(key) ?? parseSourceFile(key)
    this.parsed.set(key, parsed)
    const loaded = modelOf(key, parsed, this)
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
