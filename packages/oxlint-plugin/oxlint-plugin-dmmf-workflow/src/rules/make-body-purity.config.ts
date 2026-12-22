import { Schema as S } from 'effect'

export const Options = S.Struct({})

/**
 * There is no allowlist of pure local modules, by path or by filename suffix: a
 * list or a suffix certifies a module nobody read. A body may construct a type
 * it imports from its own package, and calls nothing else it imported.
 */

/** The global names whose invocation performs I/O (KTD3's named globals). */
export const IO_GLOBAL_NAMES: ReadonlySet<string> = new Set([
  'console',
  'process',
  'Deno',
  'fetch',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'clearTimeout',
  'clearInterval',
  'clearImmediate',
  'queueMicrotask',
])

/** The global constants a decision may reference: language built-ins with no I/O. */
export const BENIGN_GLOBAL_NAMES: ReadonlySet<string> = new Set([
  // The pure ECMAScript namespaces: every member of each is deterministic and does
  // no I/O, so a decision calls them directly. `Math` is absent because of
  // `Math.random`, `Date` because it reads the clock - both stay findings. Without
  // these the rule pushed an author to alias `JSON.stringify` and `Object.keys` to
  // module-scope bindings purely to get past it, which is worse code than it replaced.
  'Array',
  'BigInt',
  'Boolean',
  'JSON',
  'Number',
  'Object',
  'RegExp',
  'String',
  'Symbol',
  'undefined',
  'NaN',
  'Infinity',
  'Error',
])

export const PURE_BODY_EXPECTED =
  'a Workflow.make decision body whose references resolve to parameters, const locals, declarations in this same file, benign builtins, the sealed pure effect surface, or a relative import it only constructs' as const

export const IO_IMPORT_ACTUAL =
  'a reference to an I/O module carrying Effects/Layers/services or a Node I/O builtin' as const

export const IO_GLOBAL_ACTUAL =
  'a reference to an I/O global (console, process, Deno, timers, fetch) inside the decision' as const

export const MODULE_STATE_ACTUAL =
  'a reference to mutable module-level state (a let/var binding) — mutation is a second path and its read can race' as const

export const MUTABLE_LOCAL_ACTUAL = 'a reference to a mutable local binding (let/var) inside the decision' as const

export const UNRESOLVABLE_ACTUAL =
  'an identifier that resolves to no parameter, no local binding, no import and no known global' as const

export const UNSEALED_IMPORT_ACTUAL =
  'a reference to an imported binding whose module this rule cannot read, so nothing decides whether it is pure' as const

export const UNSEALED_IMPORT_FIX =
  'move the referenced code into this file, where this rule can read it, or move the decision into the file that already holds it. Pass anything a caller must supply in as data. The one use of a relative import a decision may make is constructing a type: new X(...) or X.make(...)' as const

export const IO_FIX =
  'hoist the I/O into the file that performs it and pass the result into the decision as data; delete the reference when nothing consumes it' as const

export const MODULE_STATE_FIX =
  'pass the module state in as a parameter and keep it out of the decision; delete the binding when nothing consumes it' as const

export const MUTABLE_LOCAL_FIX = 'declare it const, or delete it when nothing consumes it' as const

export const UNRESOLVABLE_FIX =
  'bind the name, import it, or delete the reference; a name this file cannot resolve is a name the decision cannot depend on' as const

export const CONTROL_FLOW_BANNED_EXPECTED =
  'a single decision path: one expression of exhaustive dispatch, with at most one defensive guard as the first statement converging immediately' as const

export const CONTROL_FLOW_BANNED_ACTUAL =
  'a control-flow construct that opens a second path inside the decision' as const

export const CONTROL_FLOW_BANNED_FIX =
  'extract the branching into the kernel and dispatch over a closed type; delete the branch when it guards nothing' as const

export const UNRESOLVABLE_MAKE_ARGUMENT_EXPECTED = 'a decision body the rules can locate in this file' as const

export const UNRESOLVABLE_MAKE_ARGUMENT_ACTUAL =
  'a Workflow.make decide property whose body is not visible from this file (missing, imported, a non-function value, or an unresolvable reference)' as const

export const UNRESOLVABLE_MAKE_ARGUMENT_FIX =
  'write the decision body inline, or bind it to a module-scope function in this file, so the one-path and purity obligations bind' as const

export const RUNTIME_IMPORT_ACTUAL =
  'a runtime import inside the decision body — import(...) or require(...) performs a module load when the decision runs' as const

export const RUNTIME_IMPORT_FIX =
  'hoist the import to the top of the file — a decision never imports at runtime; the module it loads must sit on the file\u2019s import lines where this rule reads it' as const

export const MODULE_MUTATION_ACTUAL =
  'an assignment, update, delete or mutating container-method call that changes a module-scope object from inside the decision' as const

export const MODULE_MUTATION_FIX =
  'pass the container in as data and write it where the caller owns it — a decision reads its inputs and returns a value; it never writes shared state' as const

export const IO_IMPORT_REFERENCE_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const CONTROL_FLOW_BANNED_MESSAGE =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

/** The node type a banned control-flow construct reports under, as the {{name}} slot. */
export const CONTROL_FLOW_KEYWORD_OF: Readonly<Record<string, string>> = {
  IfStatement: 'an if statement inside the decision body',
  ConditionalExpression: 'a ternary (? :) inside the decision body',
  LogicalExpression: 'a logical expression (&& or ||) inside the decision body',
  ForStatement: 'a for loop inside the decision body',
  ForInStatement: 'a for-in loop inside the decision body',
  ForOfStatement: 'a for-of loop inside the decision body',
  WhileStatement: 'a while loop inside the decision body',
  DoWhileStatement: 'a do-while loop inside the decision body',
  SwitchStatement: 'a switch statement inside the decision body',
} as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A Workflow.make decision body performs no I/O visible in the file that declares it: an I/O import, module-level state, a mutable local, an I/O global and an unbound name are refused, and control flow is limited to one converging first-statement guard. A relative import may be constructed (new X or X.make) and used in no other way, whatever its file is called.',
  },
  schema: [Options],
  messages: {
    ioImportReference: IO_IMPORT_REFERENCE_MESSAGE,
    ioGlobalReference: IO_IMPORT_REFERENCE_MESSAGE,
    moduleStateReference: IO_IMPORT_REFERENCE_MESSAGE,
    mutableLocalReference: IO_IMPORT_REFERENCE_MESSAGE,
    unresolvableReference: IO_IMPORT_REFERENCE_MESSAGE,
    unsealedImportReference: IO_IMPORT_REFERENCE_MESSAGE,
    runtimeImportReference: IO_IMPORT_REFERENCE_MESSAGE,
    moduleMutationReference: IO_IMPORT_REFERENCE_MESSAGE,
    controlFlowBanned: CONTROL_FLOW_BANNED_MESSAGE,
    unresolvableMakeArgument: CONTROL_FLOW_BANNED_MESSAGE,
  },
} as const
