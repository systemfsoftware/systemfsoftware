---
title: A third-party package's injected style element passes the CSP through its static CSS, the request's nonce, or a hash derived at build time
applies_when:
  - a third-party UI package injects a <style> element and the content security policy blocks it
  - adding a style hash, a nonce or 'unsafe-inline' to a style-src directive
  - upgrading a package whose injected styles the policy allows
tags: [design-system, csp, styles, security, third-party]
---

Allow a third-party package's runtime `<style>` element by the first of these the package supports:

1. Import its exported static stylesheet into the global stylesheet.
2. Pass it the document's per-request nonce.
3. Derive the element's `'sha256-<base64>'` source (SHA-256 of its exact UTF-8 text, in base64) while building: mount the package's public entry, hash the one `<style>` element it injects, and pass the hash to the policy builder. Fail the build when the mount injects no style, an empty or whitespace-only style, or more than one. Pin the package to an exact version in the pnpm catalog, and beside the derivation name the package, the entry mounted, the element's selector or id, and the missing nonce or stylesheet that makes the hash necessary.

Never write a hash literal in source, copy the package's CSS, seed its `<style>` element in the HTML, import an unexported path of the package, fall back to an empty hash list, or add `'unsafe-inline'`.

```typescript
// WRONG: goes stale the next time the package is upgraded
const STYLE_HASH = "'sha256-abc…'"
// RIGHT: the build derives it from the installed package
import { injectedStyleHash } from 'virtual:injected-style-hash'
```
