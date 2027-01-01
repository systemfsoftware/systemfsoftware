import * as SchemaAST from 'effect/SchemaAST'
import { isRecord } from './decision-trace.js'

const partOf = <Value>(value: Value, key: string) => isRecord(value) ? value[key] : undefined

const stringIn = <Value>(value: Value): ReadonlyArray<string> => typeof value === 'string' ? [value] : []

const literalOf = (ast: SchemaAST.AST): ReadonlyArray<string> => SchemaAST.isLiteral(ast) ? stringIn(ast.literal) : []

const literalsOf = (ast: SchemaAST.AST): ReadonlyArray<string> =>
  SchemaAST.isUnion(ast) ? ast.types.flatMap(literalsOf) : literalOf(ast)

/** @internal */
export const tagsOf = <S>(schema: S): ReadonlyArray<string> => {
  const ast = partOf(partOf(partOf(schema, 'fields'), '_tag'), 'ast')
  return SchemaAST.isAST(ast) ? literalsOf(ast) : []
}
