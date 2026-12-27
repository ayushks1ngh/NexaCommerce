# ADR-010: Stock, reservations and calls between services

- **Status:** ACCEPTED; implemented in `services/inventory` and `services/order`
- **Date:** 2026-12-27

## Context

Two people can want the last one at the same moment. Between "is it there?" and "it is
paid" lie several requests, and any of them can fail. Stock also has to be settled when no
customer is present, so the customer's token (ADR-009) isn't enough.

## Decision

### Stock

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Overselling | Never | Selling more and apologising | There is nobody to apologise. Simple to check, too |
| When to take stock | Hold it before paying, sell it after | Taking it when it goes into the cart | Carts are often abandoned |
| Two buyers at once | Lock the products' rows, always sorted by ID | Trying and repeating | The second waits a few milliseconds. Sorted, two orders can't block each other |
| Not enough of one product | The whole order is refused | Partial delivery | Partial orders need rules we don't have |
| History | One row per change, only added | Only the current number | Explains every number, and shows who changed it |
| Places | One warehouse | Several | No need yet |

### Who gives held stock back?

The Order Service, not a timer in the Inventory Service. This differs from the original plan,
which had expiring reservations.

A timer can't know whether an order is still being paid. If the payment provider is slow, the
stock would be gone when the approval arrives. The Order Service knows: every 30 seconds it
asks what has been held for more than 30 seconds, and compares that with its orders.

| The order | Its stock |
|---|---|
| Paid | Sold |
| Declined | Given back |
| Doesn't exist | Given back. The service crashed, or another request got the cart |
| Payment open | Stays held |

The same job repairs failed requests, so there is no separate list of things to retry.

### How services prove who they are

With a shared key, `SERVICE_KEY`, on routes under `/internal/`. Machine tokens from Auth0
would be the alternative. They cost money above a small number, and stock would then depend
on Auth0 being up. The key is one secret for one pair of services; that is as far as this
should go.

## Consequences

- Ordering now needs five services.
- If the Order Service is down for long, stock stays held. Nobody can order then anyway.
- An order must not take longer than `SETTLE_AFTER_SECONDS` between holding stock and being
  stored, or its stock could be given back. It normally takes milliseconds. When the payment
  is recorded, the stock is taken if it is still there; if not, the log says so.
- When two checkout pages compete for one cart, the loser holds stock for up to a minute.
- The Inventory Service doesn't know which products exist. A wrong ID gets stock too.
- Anyone who has the key can hold or sell all stock. It must stay out of the web app, which
  doesn't need it.

## Revisit when

More services need to call each other, or the platform can give each service an identity of
its own (Phases 11 and later). Then the shared key goes.
