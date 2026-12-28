import { workerdFeatureLive } from '../workerd-feature-live.js'
import { createRuleTester } from './_tester.js'

const gherkin = '@systemfsoftware/effect-gherkin-spec'
const filename = '/repo/pkg/workerd/feature.test.ts'
const options = [{ lane: 'workerd' }]

const ruleTester = createRuleTester()

ruleTester.run('workerd-feature-live', workerdFeatureLive, {
  valid: [
    {
      name: 'Should_Pass_When_FeatureDeclaresLiveBeforeBody',
      filename,
      options,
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
      options,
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
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').live('needs the real clock')
      `,
    },
    {
      name: 'Should_Pass_When_MakeFeatureComesFromAnotherModule',
      filename,
      options,
      code: `
        import { makeFeature } from './local-gherkin.js'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_ChainIsNotAFeature',
      filename,
      options,
      code: `
        const Feature = (name: string) => ({ body: (fn: () => void) => fn() })
        Feature('A feature').body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_NamespaceFeatureDeclaresLive',
      filename,
      options,
      code: `
        import * as Gherkin from '${gherkin}'
        const Feature = Gherkin.makeFeature({ it })
        Feature('A feature')
          .live('needs the real clock')
          .body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_FeatureIsOutsideTheLaneFolder',
      filename: '/repo/pkg/tests/feature.test.ts',
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
    },
    {
      name: 'Should_Pass_When_FolderNameOnlyStartsWithTheLane',
      filename: '/repo/pkg/workerd-live/feature.test.ts',
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
    },
  ],
  invalid: [
    {
      name: 'Should_Report_When_LocalFeatureChainHasNoLive',
      filename,
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive', data: { lane: 'workerd' } }],
    },
    {
      name: 'Should_Report_When_DirectMakeFeatureChainHasNoLive',
      filename,
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        makeFeature({ it })('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive', data: { lane: 'workerd' } }],
    },
    {
      name: 'Should_Report_When_NamespaceFeatureChainHasNoLive',
      filename,
      options,
      code: `
        import * as Gherkin from '${gherkin}'
        const Feature = Gherkin.makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive', data: { lane: 'workerd' } }],
    },
    {
      name: 'Should_Report_When_ComputedBodyMethodHasNoLive',
      filename,
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature')['body'](() => {})
      `,
      errors: [{ messageId: 'notLive', data: { lane: 'workerd' } }],
    },
    {
      name: 'Should_Report_When_SameRuleHasMultipleUnliveFeatures',
      filename,
      options,
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('First').body(() => {})
        Feature('Second').withLayer(layer).body(() => {})
      `,
      errors: [
        { messageId: 'notLive', data: { lane: 'workerd' } },
        { messageId: 'notLive', data: { lane: 'workerd' } },
      ],
    },
    {
      name: 'Should_Report_When_FeatureIsInAnotherConfiguredLaneFolder',
      filename: '/repo/pkg/workers/feature.test.ts',
      options: [{ lane: 'workers' }],
      code: `
        import { makeFeature } from '${gherkin}'
        const Feature = makeFeature({ it })
        Feature('A feature').body(() => {})
      `,
      errors: [{ messageId: 'notLive', data: { lane: 'workers' } }],
    },
    {
      name: 'Should_Report_ConfigurationError_When_LaneOptionIsMissing',
      filename,
      code: `const noFeature = 1`,
      errors: [{ messageId: 'configurationError' }],
    },
  ],
})
