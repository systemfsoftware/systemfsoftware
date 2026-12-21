import type { ImportOrigin } from '@systemfsoftware/oxlint-import-origin'

const SCHEMA_MODULE_SOURCE = 'effect/Schema' as const

export const isSchemaVocabularyOrigin = (origin: ImportOrigin): boolean =>
  origin.source === SCHEMA_MODULE_SOURCE || (origin.source === 'effect' && origin.importedName === 'Schema')
