# ADR-009: Orders, checkout and the shop's price rules

- **Status:** ACCEPTED; implemented in `services/order`
- **Date:** 2026-12-26

## Context

Ordering touches four services, and each step can fail or be repeated: a double click, a
lost answer, a crash in the middle. The PRD also left prices open: currency, tax and
shipping had to be decided before checkout.

## Decision

### The shop's rules

These are for learning, not for a real market:

- One currency, USD.
- Prices are final. No tax is calculated or shown.
- Shipping costs $5.00, and nothing from $50.00.
- Any saved address will do. Whether it exists isn't checked.
- No cancellations or refunds yet.

### The checkout

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Who runs it? | The Order Service asks the others, one request after another | Events | The customer is waiting for the answer. Events come in Phase 9 |
| As whom? | With the customer's own token | An account for services | Each service still checks for itself what this person may see |
| Repeated requests | An `Idempotency-Key`, unique per person in the database | Disabling the button | Also covers lost answers and two copies of the service |
| Two open checkout pages | Cart ID and version are unique among orders that aren't declined | Relying on the cart being emptied | Emptying can fail after the order is placed |
| Price changes | The request contains the total the customer saw. If it differs now, nothing is ordered | Charging the new price | Nobody pays a price they haven't seen |
| When to store | Before the payment, as `pending_payment` | After it | After a crash there is an order to put right, not a payment nobody knows about |
| No answer from the provider | The order stays open. A job asks the provider again | Treating it as declined | It may have been approved |
| A separate checkout resource | None; an order has a status from the start | `POST /checkouts`, as first planned | It would be a second record of the same thing |

### Who the customer is

An order has the User Service's ID, which lasts (ADR-006), and the token's `sub`. With the
`sub`, customers can read their orders without the User Service.

## Consequences

- Ordering needs all four services to be up. Reading orders needs only this one.
- A payment that never reached the provider is closed as declined, and the provider then
  refuses it if it arrives late. A real provider must support this, or Phase 8 needs another
  way.
- The fake provider remembers its answers in the order database (`fake_payments`). Phase 8
  removes that table.
- After a change of identity provider, `owner` has to be updated once, using the customer ID.
- Orders contain names and addresses. How long to keep them is open, and must be decided
  before real customers use the shop.
- Shipping isn't connected to stock: something can be sold that isn't there, until Phase 7.

## Revisit when

Stock (Phase 7) and real payments (Phase 8) add steps between storing and confirming.
