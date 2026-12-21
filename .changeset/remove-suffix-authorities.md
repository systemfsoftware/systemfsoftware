---
'@systemfsoftware/oxlint-plugin-dmmf-workflow': major
'@systemfsoftware/oxlint-config-dmmf': major
'@systemfsoftware/oxlint-plugin-cell-architecture': major
'@systemfsoftware/oxlint-config-cell-architecture': patch
'@systemfsoftware/oxlint-config-recommended': major
'@systemfsoftware/vitest-config': patch
---

Remove filename-based workflow lint authorities and the DMMF preset. Compiler markers and emitted artifacts now determine decision membership. The cell-architecture plugin no longer includes `sandwich-shell-is-straight-line`; the recommended preset no longer loads DMMF. Vitest's guard exemption for the deleted DMMF plugin is removed.
