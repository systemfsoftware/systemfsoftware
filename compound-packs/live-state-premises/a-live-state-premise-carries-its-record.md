---
title: A live-state premise carries the record that shows it, or is written as an open question
applies_when:
  - a requirements, design or brainstorming document states what a deployed environment, account, credential, route or host currently has or allows
  - a requirement assumes a production or staging capability, a saved app, a QA account, a secret setting, an access policy or a reachability between systems
  - choosing between design options that presuppose something exists or is reachable today
  - deciding whether a claim about a live system needs checking before a ruling or a plan rests on it
tags: [requirements, design, brainstorm, evidence, live-state, assumptions]
---

Treat a statement about what currently exists or holds on a running system as a live-state premise: a production or staging environment, an account, an app, stored data, a credential or secret setting, an access policy, a route, a host, or what can reach what. A claim about source code in a repository is not one; a claim about what that code deploys is.

Never write one as an assumption. State it with the record that shows it — a command and its output, a file and line read this session, or the owner's words and where they are recorded — or write it as an open question naming what would settle it. A ruling or a plan that would change if the premise were false stays conditional until that record exists.

This holds for absence too: "there is no non-production account for this role" carries the command and output that shows it, or it is asked as a question.

Do not present a live-state premise as settled to a reader or to the owner when nothing checked it, and do not choose among options that presuppose one.

```
WRONG  Production hosts a QA account and a saved app, so the flow can be tested there.
RIGHT  Open question: does any non-production environment host a QA account and a saved app?
       The test lands once a command's output shows one.
```
