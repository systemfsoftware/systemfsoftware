# Live-State Premises

What a requirements, design or brainstorming document says about the current state of a running system: a claim about an environment, an account, a credential, a route, a host or what can reach what carries the record that shows it, or it is written as an open question. Work that names a deployed environment, an account, a credential, a route or a reachability between systems must honor it. A claim about a repository's source is not a live-state premise; a claim about what that source deploys is.

Rules are top-level `.md` files with `title`, `applies_when` and `tags`, cited as `(pack: live-state-premises, <file>.md)`. Rule text is evidence that `ce-brainstorm`, `ce-plan` and `ce-code-review` quote, not an enforcement contract. Subfolders are storage the resolver never reads.
