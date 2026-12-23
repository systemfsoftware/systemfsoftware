# Contributing

## Setup

Requires Node 26+ and pnpm 12 (pinned via `packageManager`; `corepack enable` picks it up).

The formatter and the comment-checker hook come from the repo's nix flake: run `nix develop` (or `direnv allow` to enter it automatically) before `pnpm lint`/`pnpm format` — the dev shell puts the flake-built `dprint` (the fork's sandboxed wrapper) on PATH, `comment-checker` resolves to the sandboxed wrapper (no network, read-only working directory) that the Claude Code hook runs, and everything else still comes from Node 26 + corepack pnpm 12.

```bash
nix develop        # puts dprint, comment-checker (sandboxed), node 26 and deno on PATH
pnpm install
pnpm build        # tsdown, dependency order
pnpm typecheck    # tsc (TypeScript 7)
pnpm test         # vitest — property + composition suites
pnpm lint         # dprint check + self-hosted oxlint
```

Read [`CODING_STANDARDS.md`](CODING_STANDARDS.md) (the org-wide coding standards) and [`AGENTS.md`](AGENTS.md) (workspace invariants) first.

## Commits

[Conventional Commits](https://www.conventionalcommits.org), enforced by `commitlint` (commit-msg hook). The change intents under `.changeset/` drive each package's next version, not the type; the scope is a package directory name (or `repo`/`deps`/`release`/`ci`) and is optional but encouraged:

```
fix(rx-effect): handle empty observable
feat(effect-daemon-spec): add jitter backoff
```

## Releasing

Releases are **driven by change intents**, authored under `.changeset/` with
`pnpm change` and consumed by the shared release tooling configured in
`release.jsonc`. The bump in each intent drives that package's next version; see
[`.changeset/README.md`](.changeset/README.md) for the intent format and the
version/release flow. No manual version files.

pnpm versions each package **independently**. On push to `main` or `beta`, the
**Release** workflow reads repository state and picks a phase:

- **release**: some publishable package's current version has no git tag. The
  workflow writes an annotated `<pkg>@vX.Y.Z` tag for each such version and cuts
  a GitHub Release from that version's section in the package's `CHANGELOG.md`.
- **version**: no version is owed and change intents are pending. The workflow
  bumps every named package, writes its `CHANGELOG.md` section, and opens or
  updates the Release PR (`changeset-release/main` or `changeset-release/beta`).
- **none**: nothing to do.

A push to `beta` releases `-beta.N` versions under npm's `beta` tag; `latest`
moves only from `main`. Never merge `beta` into `main`: bring it level with
`github-release-management beta sync` and land it with
`github-release-management beta land`.

### Distribution: nix.systemfsoftware.com is the package registry

nix.systemfsoftware.com is the package registry for `@systemfsoftware` packages: producers push their package tarballs there from `main`, consumers take them through flake inputs, and nothing is published to npm.

A `<pkg>@vX.Y.Z` git tag is the durable record that a version shipped: the release set is exactly the publishable workspace versions that carry no such tag yet. A version whose tag already exists is skipped, so a release interrupted before tagging resumes on the next push to the same branch.
