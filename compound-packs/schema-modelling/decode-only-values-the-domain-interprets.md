---
title: A schema is declared for a value the code reads as a domain value, never for one it only compares, checks for presence or passes through
applies_when:
  - parsing a cookie, header, token or query value to compare it with a value the server already holds
  - deciding whether an untrusted string needs a schema, a TemplateLiteralParser or a branded type
  - forwarding an opaque header, token or payload unchanged
tags: [schema, boundary, template-literal, equality, untrusted-input]
---

Declare a schema for an input only when code reads the decoded value: inspects a field, transforms it, stores it or decides on it.

When untrusted text is only compared with a value the server already trusts, encode the trusted value and compare the text with it. A match is exactly the trusted value, so the comparison is a stronger check than any format check, and it needs no parser. Compare in constant time when the value is a secret or a MAC. Never declare a schema only to check that a value is present, or to forward an opaque header, token or payload unchanged.

```typescript
// WRONG: decodes the cookie into branded types only to compare it with the server's own assent
const AssentCookie = S.TemplateLiteralParser([Assent.fields.terms, '.', Assent.fields.privacy])
const current = Option.filter(
  S.decodeUnknownOption(AssentCookie)(raw),
  ([terms, , privacy]) => terms === agreement.assent.terms && privacy === agreement.assent.privacy,
)
// RIGHT: compare the text with the trusted value's encoding
const current = raw === assentCookieValueOf(agreement.assent)
```
