# What the two domains do

Both sides of the contest implement exactly this. A planted bug changes one thing said here.

Every command carries a request id. Sending the same command again with the same id does nothing more and gives the same answer. What an event causes is delivered at least once, in any order, and takes effect once. A refused command changes nothing and records nothing.

Amounts are whole cents above zero.

## Bank

Somebody who sends a command is a customer, with a customer id, or an agent of the bank.

### Account

An account is unopened, open or closed. An open account has a customer, an owner's name, a balance, a reason why it is frozen or none, and the sum withdrawn on the last day money was withdrawn.

| Command             | Refused, in this order                                                                                    | Otherwise                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Open                | already opened once                                                                                       | opens for the given customer and name, with balance zero and not frozen                     |
| Change owner        | not open; the sender is not an agent                                                                      | the account belongs to the given customer                                                   |
| Deposit             | not open; a customer who does not own it                                                                  | the balance rises by the amount                                                             |
| Withdraw            | not open; a customer who does not own it; frozen; more than the balance; more than the daily limit leaves | the balance falls by the amount                                                             |
| Freeze              | not open; a customer who does not own it                                                                  | frozen with the given reason; an account that is frozen stays as it is                      |
| Close               | not open; a customer who does not own it; the balance is not zero                                         | closed for good                                                                             |
| Record a settlement | never                                                                                                     | an open account's balance rises by the amount; for any other, a late settlement is recorded |

The daily limit is 100000 cents for each account and each UTC day. Money sent by a transfer does not count. Nothing unfreezes an account. Money may come in while an account is frozen.

A late settlement is paid back through the payment service, once, with its own amount. The service answers with a refund id, which is recorded.

### Transfer

A transfer has an id, a source, a destination, an amount and the person who asked.

1. Asking is refused when the id was asked before, or else when the source is the destination.
2. Below 10000 cents the transfer is cleared at once. From 10000 cents on it waits for an agent.
3. Approving is refused when the sender is not an agent, or else when the transfer is not waiting. Otherwise the transfer is cleared.
4. A transfer that still waits 24 hours after it was asked for fails with "not approved in time".
5. A cleared transfer debits the source, on behalf of the person who asked. That is refused like a withdrawal, but without a daily limit. A refused debit ends the transfer as failed, with the reason.
6. After the debit the destination is credited, and the transfer is completed.
7. When the destination is not open, the source gets the amount back, and the transfer ends as failed.
8. When the source was closed in the meantime, the amount is recorded as stranded, and the transfer ends as failed.

A transfer that has completed or failed never changes again.

### Registration

Registering gives a customer a name and a username, both at once or neither. It is refused when a customer registers another customer, when the customer is registered, or when the username is taken, in this order. An agent may register anybody. A registered customer gets a main account in their name, unless it is open already.

### What the bank promises

| Name                          | Promise                                                                                                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| never-overdrawn               | An open account's balance is zero or more.                                                                                                                                                  |
| daily-limit                   | Withdrawals from one account in one UTC day never pass 100000 cents.                                                                                                                        |
| closed-stays-closed           | A closed account never opens again.                                                                                                                                                         |
| money-leaves-by-two-doors     | A balance falls only by a withdrawal or a transfer's debit.                                                                                                                                 |
| agents-change-owners          | Only an agent changes who owns an account, and it then belongs to the customer named.                                                                                                       |
| own-account-only              | A customer deposits, withdraws, freezes, closes or sends money only on an account they own.                                                                                                 |
| frozen-pays-nothing           | A frozen account's balance never falls, and it stays frozen.                                                                                                                                |
| closing-loses-nothing         | An account closes only at a balance of zero.                                                                                                                                                |
| opens-empty                   | A new account belongs to the customer named, is not frozen and holds nothing.                                                                                                               |
| event-tells-the-truth         | An event's amount is what the command asked for and what the balance changed by, up or down as its name says, and its balance is the balance stored.                                        |
| refused-when-said             | A command is refused exactly when a reason given above holds, and with the first one that holds.                                                                                            |
| nothing-is-ignored            | A command that is not refused records what it did. Only freezing a frozen account does nothing, and ending a transfer that is no longer waiting for it.                                     |
| large-needs-approval          | A transfer of 10000 cents or more debits only after an agent approves it.                                                                                                                   |
| money-goes-where-asked        | A transfer debits its source and credits its destination with the amount asked for, on behalf of the person who asked, at most once each; money goes back only to the source, at most once. |
| no-money-lost                 | Every cent debited by a transfer is credited, refunded or recorded as stranded, and no cent twice.                                                                                          |
| outcome-tells-the-truth       | A transfer is completed exactly when its destination was credited.                                                                                                                          |
| every-transfer-ends           | Every transfer ends completed or failed.                                                                                                                                                    |
| approval-lasts-a-day          | A transfer that waits for an agent fails 24 hours after it was asked for, not earlier and not later.                                                                                        |
| ended-stays-ended             | A transfer that ended never changes again.                                                                                                                                                  |
| name-held-by-its-customer     | A claimed username and a registered customer name each other, and a held name never changes hands.                                                                                          |
| customers-register-themselves | A customer registers nobody but themselves.                                                                                                                                                 |
| registered-has-account        | Every registered customer ends with a main account, opened in their name.                                                                                                                   |
| settlement-returned           | Each settlement on an account that is not open is paid back once, with its own amount, and the refund id the payment service gave is recorded.                                              |

## Order taking

One command places an order: an order id, a customer's name and email address, a shipping address, a billing address and lines. Each line has an id, a product and a quantity. A widget is ordered in units, a gizmo in hundredths of a kilogram.

1. **Validate.** The shop is asked whether both addresses exist and which products it knows. The order is refused as invalid when an address does not exist, a product is not known, or a quantity is not a whole number in range.
2. **Price.** The shop is asked for the price of every product, for one unit or one hundredth of a kilogram. A line costs its quantity times its price, and the amount to bill is the sum of all lines. Pricing fails when a product has no price, when a line costs more than 100000 cents, or when the amount to bill is more than 1000000 cents.
3. **Acknowledge.** The shop sends a letter to the customer's email address, and says whether it was sent.
4. **Record.** The order is recorded as placed, with its lines and its amount. When the amount is above zero, a bill is recorded with the billing address. When the letter was sent, an acknowledgment is recorded with the email address.

A price may be zero. An order may have no lines; it then costs nothing.

### What order taking promises

| Name                         | Promise                                                                                                                                  |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| only-valid-orders-are-priced | A price is worked out only from an order whose addresses, products and quantities were checked and hold.                                 |
| units-in-range               | A widget is ordered in whole units from 1 to 1000.                                                                                       |
| kilograms-in-range           | A gizmo is ordered in whole hundredths of a kilogram from 5 to 10000.                                                                    |
| lines-kept                   | The placed order holds the lines the customer ordered: the same ids, products and quantities, each once.                                 |
| total-is-the-sum             | Each line costs its quantity times the price the shop gave, and the amount to bill is the sum.                                           |
| bill-in-range                | A line costs at most 100000 cents, and the amount to bill is from 0 to 1000000 cents.                                                    |
| billed-when-owed             | A bill is recorded exactly when the amount to bill is above zero, and for that amount.                                                   |
| acknowledged-when-sent       | An acknowledgment is recorded exactly when the letter was sent, with the customer's email address.                                       |
| addresses-kept               | The bill holds the billing address the customer gave.                                                                                    |
| failure-is-said              | An order is refused exactly when a reason given above holds, and a refused order records no placed order, no bill and no acknowledgment. |

## What no bug may be about

- How long a text may be or what an email address, a postal code or a product code looks like.
- The same order id placed by a second request. One side remembers it and the other does not.
- The wording of a reason or the name of an event.
