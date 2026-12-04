---
"@systemfsoftware/vitest-config": patch
---

A test block whose plugins include Storybook's vitest plugin (`storybookTest()` from `@storybook/addon-vitest/vitest-plugin`, the plugin named `vite-plugin-storybook-test`) no longer gets the guard setup file. Storybook registers every story with vitest's own `test`, so the guard refused every story with "this test was registered with vitest's it" before its play function ran. This applies to an inline project, to an `extends: true` project whose root carries the plugin, and to a config with no projects, whatever package it is in, so a new Storybook consumer needs no entry in the exemption table. Every other block keeps the guard.
