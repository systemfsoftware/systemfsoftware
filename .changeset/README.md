# Changesets

This directory holds change-intent files consumed by the shared release tooling
([`pnpm-release-management`](https://github.com/systemfsoftware/pnpm-release-management)),
configured in [`release.jsonc`](../release.jsonc). One file per change, authored
with:

```
pnpm change --bump <none|patch|minor|major> --summary "<changelog entry>" [<pkg>...]
```

- An intent's frontmatter names each package and its bump,
  `"<pkg>": <none|patch|minor|major>`. Its body is the changelog entry, published
  verbatim in the release notes.
- A PR that changes a publishable package's turbo `build` hash MUST ship with
  an intent here. The Changeset Check workflow runs
  `changeset-management check` against the PR's base and blocks the PR when a
  changed hash is not named (`release.jsonc` `gate`). The hash is turbo's own
  verdict: source and config files, the manifest, the build command, and
  dependency-task changes all re-hash; a README or lockfile-only edit does not.
  A README- or LICENSE-only edit still changes the packed tarball (both are
  always packed), so a package tagged at its current version needs a `patch`
  intent that no PR check demands: review catches it, and `release plan`
  otherwise refuses it with `TagIntegrityMismatch`, or with
  `TagAnnotationLightweight` when the tag records no digests (below).
- `--bump none` records a change that needs no release. For a publishable
  package tagged at its current version, it is correct only when the packed
  tarball stays byte-identical: when the tarball changes, `package/package.json`
  included, the package earns at least `patch`, even for a devDependency-only,
  script-only or transitive change. A bare `workspace:^` packs as
  `^<current version>`, so a dependency's bump changes the dependent's packed
  manifest, and the release tooling's tag digest check (`verifyIntegrity` in
  `pnpm-release-management` at `8cd6e83009531de040cd9c03e1370b4966fd2a12`)
  fails `release plan` with `TagIntegrityMismatch` on such a `none` row. A
  lightweight tag records no digests, so `none` is never correct for a package
  whose current version carries one: `release plan` refuses it with
  `TagAnnotationLightweight` whatever its tarball, and it moves on only through
  a releasing intent (below). A `none` on a behavior-visible change is the same
  silent non-release the gate exists to catch.
- Edits that re-hash every package at once (a shared `@systemfsoftware/tsconfig`
  file, `turbo.json`, the global `patch-tsgo-if-needed.mjs`, or a file inside a
  nested-workspace fixture under `testResources`) demand an intent per package.
- Catalog value flips in `pnpm-workspace.yaml` change no package hash, so this
  verdict never sees them. They do change the packed manifest of every package
  that names the entry, and the Changeset Check `packed-manifest` job demands an
  intent that releases each one (`pnpm change --bump patch <pkg>...`).
- This README is NOT a changeset: the gate requires a file whose frontmatter
  parses as `"<pkg>": <none|patch|minor|major>`.

## Versioning

`release.jsonc` names no `strategy`, so pnpm (12.9.0 or newer) versions every
package on its own, from the intents that name it, and records the consumed
intents in `.changeset/ledger.yaml`. Private packages are versioned but never
tagged or released.

## Release workflow

Every push to `main` or `beta` runs `.github/workflows/release.yml`, which calls
the shared Release workflow at a pinned commit. A push to `main` releases stable
versions, and a push to `beta` releases `-beta.N` versions under npm's `beta` tag.
Its `plan` step derives the phase from repository state, never from a
pull-request event:

- **release** — some publishable package's current version has no
  `<pkg>@v<version>` git tag. `release tag` writes an annotated tag for each
  such version, recording the integrity and file digests of the tarball the
  flake builds at that commit. `release release` then cuts a GitHub Release
  whose body is that version's section in the package's `CHANGELOG.md`.
- **version** — no version is owed and intents are pending. `version bump`
  consumes every intent, moves each named package's version, and writes a
  section in each moved package's `CHANGELOG.md`. On `beta` the intents stay
  until the beta lands. `release pr` commits that tree to
  `changeset-release/main` or `changeset-release/beta` and opens or refreshes
  `chore(release): version packages`, and the workflow dispatches `ci.yml` on
  that branch.
- **none** — nothing is owed and no intent is pending.

Owed versions come first: a push that leaves a version untagged releases it
before any pending intent is versioned. Merging the release PR therefore makes
the next push release the versions it moved.

A tagged package that no pending intent names is checked against its tag: the
tarball the flake builds now must match the digests the tag's annotation
recorded. Tags made before the shared tooling are lightweight and record
nothing, so a package whose current version carries one moves on only through
a releasing intent.

## Changelog files

`pnpm-workspace.yaml` sets `versioning.changelog.storage: repository`, so
`version bump` adds a `## <version>` section to each moved package's
`CHANGELOG.md`, and the release phase reads that section as the GitHub Release
body. Never delete a section before its version has a GitHub Release.

## Interruption safety

The Release workflow concurrency group is `release-${{ github.ref }}` with
`cancel-in-progress: false`. Pushes to one branch queue; they never cancel an
in-flight release run, and `main` and `beta` do not wait on each other.

- An interrupted **version** job is safe: it only commits on the isolated
  `changeset-release/*` branch and opens or updates a PR; `main` and `beta` are
  untouched.
- An interrupted **release** job resumes only before its tags are pushed: the
  release phase owes exactly the versions with no tag, so a version with no tag
  is still owed on the next run. Once `release tag` has pushed a version's tag,
  that version leaves the cycle, and a GitHub Release the run did not cut is
  never retried. Cut it by hand from the version's `CHANGELOG.md` section.

Packages are distributed two ways. The release path writes a git tag and a
GitHub Release for each unreleased version, and then, because the release
workflow sets `npm-publish: true`, publishes every version npm lacks to npm
through OIDC trusted publishing, with no npm token. A package new to npm needs
its name reserved and the release workflow trusted once, from a person's npm
session:

```bash
npm login
nix run github:systemfsoftware/pnpm-release-management#npm-trust -- systemfsoftware/systemfsoftware
```

The same packages are also consumed as this repository's Nix flake outputs from
a git ref (pinned by `flake.lock` rev + narHash, run in a bubblewrap sandbox).
