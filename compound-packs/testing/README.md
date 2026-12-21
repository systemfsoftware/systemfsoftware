# Testing

Prescriptive rules for what behavior tests specify, how scenarios, assertions, adapters, fakes and contract suites are built, and how each test chooses the narrowest honest seam: public entries for consumer behavior, direct internal imports for focused units, and real scoped resources for platform boundaries. Integration I/O uses the lightest real engine that supports its contract: an in-process embedded engine, the platform's local runtime or a scoped process, or a scoped container or KVM microVM. The pack also covers failing tests, surviving mutants, and why configuration gets no test or gate.

Rules are top-level `.md` files with `title` and `applies_when`, cited as `(pack: testing, <file>.md)`. Subfolders are storage ignored by discovery.
