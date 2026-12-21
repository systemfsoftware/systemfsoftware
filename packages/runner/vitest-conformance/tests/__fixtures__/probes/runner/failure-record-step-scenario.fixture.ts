/**
 * Nested Vitest probe for failure-record.integration.test.ts: a Gherkin step fails with Unauthorized so the outer
 * integration scenario can verify the StepError record. Kept as a fixture because the pre-push test gate treats a
 * committed Gherkin Feature with the integration suffix as a unit test in an integration file.
 */
import { Gherkin, Given, it, makeFeature, Then } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Layer } from 'effect'
import { Unauthorized } from './failure-record-step.fixture.js'

const Feature = makeFeature({ it })

Feature('Failing step record')
  .withLayer(Layer.empty)
  .body(({ scenario }) => {
    scenario(
      'A Given step fails with a message-less error',
      Gherkin.Do.pipe(
        Given('a user logs in')('login', () => Effect.fail(Unauthorized.make({ user: 'bob' }))),
        Then('the login is accepted')((s, expect) => expect(s.login).toEqual('ok')),
      ),
    )
  })
