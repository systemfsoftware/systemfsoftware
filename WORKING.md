# Working

Rules for every agent in a systemfsoftware repository. Each repository imports
this file into its always-on `AGENTS.md` or `CLAUDE.md`. Local instructions may
narrow these rules, never loosen them.

- **SF-WRK-1** Deliver the whole task. Stop only when merged, in the merge
  queue, or blocked by something only the owner holds, and state which applies.
- **SF-WRK-2** Do reversible work without asking. Send any design or technical
  decision you would ask the owner to Gemini, report its answer, and proceed.
- **SF-WRK-4** Never run full test suites, end-to-end tests, or microVM runs on
  shared hosts; leave them to CI.
- **SF-WRK-5** Before any destructive or broad action, restate the instruction's
  verb and object in one line and act strictly on that, not on a nearby
  interpretation.
- **SF-WRK-6** Run work as one agent loop: the context that writes the plan
  carries it out and revises it as results arrive, keeping coupled planning,
  implementation, and iteration together rather than splitting them across
  sequential handoff subagents. Keep that loop lean by loading skills and tools
  on demand and batching independent tool calls in one turn. A subagent fits
  when the owner asks for one or when a piece of work needs little from the rest
  of the task—such as an independent research path, parallel work in a fresh
  context, or a review blind to its author—returning a compact result to the
  main loop.
- **SF-WRK-7** Separate generation from verification. Done needs the concrete
  proof `SF-FIN-1` names, produced by something other than the author (compiler,
  deterministic tests, CI); a fresh-context reviewer's verdict adds to that
  proof and never replaces it, and the author's self-approval never counts.
- **SF-WRK-8** Scale review depth to blast radius and reversibility, never by
  the authoring agent's self-classification. A change is non-behavioural only
  when every file it touches is documentation other than instruction files
  (`AGENTS.md`, `CLAUDE.md`, this constitution, skills, review and coding
  standards), or when the repository's risk check classifies it so; every other
  change is behavioural. Read the risk tier from the repository's risk check,
  which combines a deterministic structural floor and the owner's declared
  high-risk paths with an independent calibrated classifier and fails closed;
  where a repository has no risk check, every behavioural change is high-risk.
  Every behavioural change receives independent review after its checks pass.
  Before refactoring brownfield or untested code, commit characterization tests
  that pass against the unmodified code; record non-trivial read-only
  archaeology as a committed file under `docs/` in the same PR; and migrate in
  complete units, removing the legacy path in the same PR.
- **SF-WRK-9** Give every behavioural PR a body that states intent and
  non-goals, load-bearing decisions and rejected alternatives, raw verification
  evidence (commands, and CI run IDs once CI has run), the test and grader
  changes, and its rollback or live post-deploy check. Update the body whenever
  the head changes what it says, and name the head SHA it describes.
- **SF-FIN-1** Never claim a task is done, blocked, or broken without concrete
  proof, such as a passing command, compiler error, or observed system state.
