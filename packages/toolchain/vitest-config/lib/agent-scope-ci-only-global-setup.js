/**
 * The agent-scope global setup for a block marked `ci-only`: it refuses every agent run outside CI,
 * whatever the package changed, and runs normally everywhere else.
 */
import { createAgentScopeGlobalSetup } from './agent-scope-global-setup.js'

export default createAgentScopeGlobalSetup('ci-only')
