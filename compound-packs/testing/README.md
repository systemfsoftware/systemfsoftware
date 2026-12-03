# Testing

Prescriptive rules for what behaviour tests specify, how scenarios, assertions, adapters, fakes and contract suites are built, what an integration test exercises (one adapter against a real resource, never the subject's logic driven through I/O, which is an end-to-end test: `e2e-testing` pack) and where its I/O runs (the lightest real engine the adapter needs—an in-process embedded engine, the platform's local runtime, or a scoped KVM microVM—never in containers or on the host), how failing tests and surviving mutants are resolved, and why configuration gets no test or gate.

Rules are top-level `.md` files with `title` and `applies_when`, cited as `(pack: testing, <file>.md)`. Subfolders are storage ignored by discovery.
