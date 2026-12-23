---
"@systemfsoftware/differential-spec": major
---

Depends on fast-check 5: arbitraries passed to the differential and metamorphic checks must come from fast-check 5. A disparity report's reproduction line now reads `fc.assert(property, { seed, path })`, because fast-check 5 removed `fc.check`.
