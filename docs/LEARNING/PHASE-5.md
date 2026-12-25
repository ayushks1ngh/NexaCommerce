# Phase 5 Learning Record — Cart Service

- **Phase status:** CODE COMPLETE. The check with a real Auth0 tenant is open, as for
  Phases 2 to 4 (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-26
- **Related:** ADR-008, `services/cart/README.md`, `docs/ROADMAP.md` Phase 5

## Concepts

- **Idempotent request** — sending it twice has the same result as once. "Set to 3" is,
  "add 1" isn't.
- **Aggregate** — cart and items change together, under one lock and one version. That is
  what makes "at most 50 products" hold when 55 requests arrive at once.
- **Who decides?** — the cart knows what somebody wants. Only the Product Service knows
  what it costs. Everything the cart stores about price is a memory.
- **Partial failure** — when another service is down, "I don't know" must not turn into
  "no".
- **Timeout** — a service that never answers is worse than one that is down. Without a
  limit, its callers hang too.

## Things that went wrong, and why

- **"Add to cart" failed after an hour of browsing.** It starts by reading the cart, and
  reads never renewed an expired access token, because pages must not (ADR-006). But this
  read happens in a form action, which may. Found in review; no test had waited that long.
- **Two deployments could run the same migration at once.** The end-to-end tests start the
  Product Service twice, which made it visible. Migrations now take a database lock.
- **A long product name made the page wider than a phone.** A CSS grid without a set
  column grows with its content. The address page had the same mistake in Phase 3.

## Questions to be able to answer

1. Why is there no `POST /items`?
2. Two pages add the same product at the same moment. How do both additions survive?
3. Why does the cart keep a price it never charges?
4. Why is the Product Service asked before the cart is locked, and not after?
5. What does a customer see when the Product Service is down, and what can they do?

## Not built on purpose

Guest carts, saved lists, stock (Phase 7), discounts, ordering (Phase 6).
