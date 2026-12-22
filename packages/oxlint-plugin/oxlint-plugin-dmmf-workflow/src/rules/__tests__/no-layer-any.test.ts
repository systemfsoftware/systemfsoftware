import { RuleTester } from 'oxlint/plugins-dev'
import * as vitest from 'vitest'

import { ACTUAL, EXPECTED, FIX } from '../no-layer-any.config.js'
import { noLayerAny } from '../no-layer-any.js'

RuleTester.it = vitest.it
RuleTester.itOnly = vitest.it.only
RuleTester.describe = vitest.describe

const ruleTester = new RuleTester({ languageOptions: { parserOptions: { lang: 'ts' } } })

const layerAny = (name: string) => ({
  messageId: 'layerAny',
  data: { name, expected: EXPECTED, actual: ACTUAL, fix: FIX },
})

ruleTester.run('no-layer-any', noLayerAny, {
  valid: [
    {
      name: 'Should_Accept_ALayerWithNamedServices',
      code: `import { Layer } from 'effect'
export type Live = Layer.Layer<Services>`,
    },
    {
      name: 'Should_Accept_ALayerTypeFromTheModuleSubpath',
      code: `import type { Layer } from 'effect/Layer'
export type Live = Layer<Services>`,
    },
    {
      name: 'Should_Accept_ALayerWithEveryTypeArgumentNamed',
      code: `import { Layer } from 'effect'
export type Live = Layer.Layer<Output, never, Input>`,
    },
    {
      name: 'Should_Ignore_ALocalNameThatIsNotTheEffectLayer',
      code: `const Layer = { Any: 1 }
export type NotALayer = Layer.Any`,
    },
    {
      name: 'Should_Ignore_LayerAny_InATestFile',
      filename: '/repo/pkg/src/layer.test.ts',
      code: `import { Layer } from 'effect'
export type Loose = Layer.Any`,
    },
  ],
  invalid: [
    {
      name: 'Should_Refuse_LayerAny',
      code: `import { Layer } from 'effect'
export type Loose = Layer.Any`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_LayerLayerWithAny',
      code: `import { Layer } from 'effect'
export type Loose = Layer.Layer<any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_LayerLayerWithAnyInAnotherSlot',
      code: `import { Layer } from 'effect'
export type Loose = Layer.Layer<Output, any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_LayerAnyThroughARenamedImport',
      code: `import { Layer as L } from 'effect'
export type Loose = L.Any`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_LayerLayerAnyThroughARenamedImport',
      code: `import { Layer as L } from 'effect'
export type Loose = L.Layer<any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_LayerAnyThroughANamespaceImport',
      code: `import * as Layer from 'effect/Layer'
export type Loose = Layer.Any`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_LayerLayerAnyThroughANamespaceImport',
      code: `import * as L from 'effect/Layer'
export type Loose = L.Layer<any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_LayerAnyThroughTheEffectNamespace',
      code: `import * as Effect from 'effect'
export type Loose = Effect.Layer.Any`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_LayerLayerAnyThroughTheEffectNamespace',
      code: `import * as Effect from 'effect'
export type Loose = Effect.Layer.Layer<any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_AnyImportedFromTheLayerModule',
      code: `import { Any as Loose } from 'effect/Layer'
export type Bad = Loose`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_ALayerTypeFromTheModuleSubpathWithAny',
      code: `import type { Layer as L } from 'effect/Layer'
export type Bad = L<any>`,
      errors: [layerAny('Layer.Layer<any>')],
    },
    {
      name: 'Should_Refuse_ATypeAliasOfLayerAny',
      code: `import { Layer } from 'effect'
type Bad = Layer.Any
export type Worse = Bad`,
      errors: [layerAny('Layer.Any')],
    },
    {
      name: 'Should_Refuse_LayerAnyInsideANestedTypeArgument',
      code: `import { Layer } from 'effect'
export type Loose = Layer.Layer<Layer.Any>`,
      errors: [layerAny('Layer.Any')],
    },
  ],
})
