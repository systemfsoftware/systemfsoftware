import { workerdFeatureLive } from '../workerd-feature-live.js'
import { createRuleTester } from './_tester.js'

const gherkin = '@systemfsoftware/effect-gherkin-spec'
const filename = '/repo/pkg/workerd/feature.test.ts'

const ruleTester = createRuleTester()

ruleTester.run('workerd-feature-live', workerdFeatureLive, {
  valid: [
    {
      name: 'Should_Pass_When_FeatureDeclaresLiveBeforeBody',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature')
          .live('needs the real clock')
          .body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_ChainDeclaresLiveAfterBody',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature')
          .withLayer(layer)
          .body(() => {})
          .live('needs the real clock')
      `,
    },
    {
      name: 'Should_Pass_When_FeatureHasNoBody',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').live('needs the real clock')
      `,
    },
    {
      name: 'Should_Pass_When_MakeFeatureComesFromAnotherModule',
      filename,
      code: `
        import { makeFeature } from './local-gherkin.js'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_ChainIsNotAFeature',
      filename,
      code: `
        const Feature = (name: string) => ({ body: (fn: () => void) => fn() })
        Feature('A feature').body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_NamespaceFeatureDeclaresLive',
      filename,
      code: `
        import * as Gherkin from '${gherkin}'
        const Feature = Gherkin.makeFeature({ it })
        Feature('A feature')
          .live('needs the real clock')
          .body(() => {})
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_LocalFeatureChainHasNoLive',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive' }],
    },
    {
      name: 'Should_Report_When_DirectMakeFeatureChainHasNoLive',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        makeFeature({ it })('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive' }],
    },
    {
      name: 'Should_Report_When_NamespaceFeatureChainHasNoLive',
      filename,
      code: `
        import * as Gherkin from '${gherkin}'
        const Feature = Gherkin.makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive' }],
    },
    {
      name: 'Should_Report_When_ComputedBodyMethodHasNoLive',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature')['body'](() => {})
      `,
      errors: [{ messageId: 'notLive' }],
    },
    {
      name: 'Should_Report_When_SameRuleHasMultipleUnliveFeatures',
      filename,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('First').body(() => {})
        Feature('Second').withLayer(layer).body(() => {})
      `,
      errors: [{ messageId: 'notLive' }, { messageId: 'notLive' }],
    },
  ],
})
