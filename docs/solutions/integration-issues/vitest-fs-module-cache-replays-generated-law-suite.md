---
title: Vitest's File-System Module Cache Replays a Generated Law Suite After the Schema Set Changes
date: "2026-12-05"
track: knowledge
problem_type: integration_issue
category: integration-issues
module: effect-schema-vite
component: vitest fsModuleCache
tags: [vitest, fs-module-cache, vite-plugin, code-generation, stale-cache]
severity: high
captured: 2026-12-05
last_updated: 2026-12-05
---

# Vitest's file-system module cache replays a generated law suite after the schema set changes

## Problem

`inlineSchemaTests` replaces a consumer's `src/schema-laws.test.ts` with a suite generated from every schema exported under `src/`. The file on disk is a one-line placeholder that never changes.

Vitest 5 turns `fsModuleCache` on by default. It keys a cached transform on the module's source text and on any cache-key generators the project's plugins register. After a schema was added, renamed or removed, the next run replayed the suite generated from the old schema set. Its imports of names that no longer exist resolved to `undefined`, and the run failed with `TypeError: Cannot read properties of undefined (reading 'ast')` inside `recursionLaws`. The stack points at the placeholder file, which makes the cause hard to see.

Moving `node_modules/.vitest-cache` aside made the same suite pass.

## Fix

The plugin registers a cache-key generator in `configureVitest`. The generator returns `false` for the law file, which tells Vitest not to cache that module, and returns `undefined` for every other module, so their caching is unchanged.

## Learned

- A plugin whose transform output depends on files other than the module being transformed must take part in Vitest's cache key. Returning `false` opts the module out of the cache; returning a string adds to its key.
- A failure that clears when the cache directory is moved aside points at a cache key that is missing an input.
