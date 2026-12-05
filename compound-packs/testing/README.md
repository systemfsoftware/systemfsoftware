# Testing

Prescriptive rules for what behaviour tests specify, how scenarios, assertions, adapters, fakes and contract suites are built, what an integration test exercises (a boundary adapter, subsystem or shipped artifact against a real dependency or runtime) and where its I/O runs (the lightest scoped engine that supports its contract: an in-process embedded engine, the platform's local runtime or a scoped process, or a scoped container or KVM microVM), how failing tests and surviving mutants are resolved, and why configuration gets no test or gate.

Rules are top-level `.md` files with `title` and `applies_when`, cited as `(pack: testing, <file>.md)`. Subfolders are storage ignored by discovery.
