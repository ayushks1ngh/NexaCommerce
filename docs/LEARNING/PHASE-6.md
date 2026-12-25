# Phase 6 Learning Record — Order Service

- **Phase status:** CODE COMPLETE. The check with a real Auth0 tenant is open, as for
  Phases 2 to 5 (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-26
- **Related:** ADR-009, `services/order/README.md`, `docs/ROADMAP.md` Phase 6

## Concepts

- **Idempotency key** — the client names its request. If the answer gets lost, it sends the
  same name again and gets the first result.
- **Snapshot** — an order is a record of what was agreed. If it pointed to the product
  instead, every price change would rewrite the past.
- **State machine** — a list of the allowed steps. Everything else is refused, whoever asks.
- **Orchestration** — one service leads and asks the others in turn. Easy to follow, but it
  needs all of them at that moment.
- **No transaction across services** — a database can undo its own steps, not a payment. So
  the order of the steps decides what a crash leaves behind.
- **Three outcomes, not two** — approved, declined, and "we don't know". Most mistakes in
  payment code come from forgetting the third.
- **Reconciliation** — a job that looks for unfinished work and asks what became of it.

## Things that went wrong, and why

- **Two people clicking "shipped" at once: one got an error,** although the order was shipped
  as they wanted. The code looked at the status only before the change. Now it looks again
  after losing the race.
- **The order status was off-screen on phones.** It was the last column of the table.

## Questions to be able to answer

1. Why does the key come from the client and not from the server?
2. The payment was approved, then the service crashed. What happens next?
3. Why is it not enough to empty the cart after ordering?
4. Why does the request contain the total, if the service calculates it anyway?
5. What would go wrong if an unanswered payment counted as declined?

## Not built on purpose

Stock (Phase 7), real payments (Phase 8), events and e-mails (Phase 9), cancellations,
refunds, tax, tracking numbers.
