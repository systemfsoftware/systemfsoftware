The attached `behaviour.md` describes two small domains, a bank and order taking. Somebody will write this software. Write down 24 bugs: mistakes that developers make when they write software like this.

You see only the description. You do not know how it is built, how it is tested or what the bugs are for. Do not look anything up.

Write 16 bugs for the bank and 8 for order taking, and three of each kind, two in the bank and one in order taking:

- `limit`: a limit or a range is wrong or not kept;
- `permission`: somebody may do what they may not, or may not do what they may;
- `order-of-events`: something happens before or after it should, or is accepted at the wrong moment;
- `race`: two things happen at about the same time and the result is wrong;
- `lost-or-doubled`: something is lost, or takes effect twice;
- `missing-case`: a case that the description names is not handled;
- `wrong-amount`: an amount is worked out, kept or passed on wrongly;
- `outside-answer`: an answer from the payment service or the shop is handled wrongly.

Each bug:

- changes one thing that the description says;
- breaks at least one promise in the two tables of promises, and names it;
- can be seen from outside: a command, what happens, and what should have happened;
- uses only things the description names;
- is not about anything under "What no bug may be about";
- is a different mistake from every other bug on the list.

Answer with one JSON array and nothing else. Each element:

```json
{
  "id": "N01",
  "domain": "bank",
  "kind": "limit",
  "title": "the mistake in one line",
  "now": "what the software does with the bug",
  "right": "what the description says it does",
  "seen_when": "the shortest steps that show it, with amounts",
  "promise": "the name of the promise it breaks"
}
```

`domain` is `bank` or `order-taking`. Number the bugs N01 to N24.
