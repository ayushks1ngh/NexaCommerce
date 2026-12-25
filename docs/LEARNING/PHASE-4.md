# Phase 4 Learning Record — Product Service

- **Phase status:** CODE COMPLETE. The admin pages need the same check with a real
  Auth0 tenant as Phases 2 and 3 (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-25
- **Related:** ADR-007, `services/product/README.md`, `docs/ROADMAP.md` Phase 4

## Concepts

- **Draft and published** — a state of the product, changed by its own request with its
  own permission. A normal edit can't publish by accident.
- **Optimistic concurrency** — nobody locks anything. Each save names the version it
  started from, and the database changes the row only if that is still the version.
- **Cursor paging** — "after this price and this ID" instead of "skip 40". The ID is
  needed because many products share a price.
- **Full-text search** — PostgreSQL stores word stems, so "shoes" finds "shoe". An index
  finds them without reading every product.
- **Partial index** — covers only published products, because only those are listed.
- **Cache tags** — answers are kept under a name. After a change, everything under that
  name is dropped.

## Things that went wrong, and why

- **Times lose digits in JavaScript.** PostgreSQL keeps microseconds, `Date` keeps
  milliseconds. A cursor made from a `Date` would skip or repeat products.
- **One safeguard had no test.** A cursor also names its sorting. Removing that check
  broke nothing, because the test used a date where a price was expected, which another
  check caught. It now also tries "cheapest first" with "dearest first".
- **A missing product answered 200.** Pages are streamed, so the status is sent first.
  See ADR-007 for why that stayed.
- **A test blamed the cache.** It waited for the headers only and stopped the service
  while the page was still loading.

## Questions to be able to answer

1. Why does the public API answer 404 for a draft, and not 403?
2. Why must a "not found" answer not be cached like a product?
3. Two editors save at the same moment. What exactly makes one of them fail?
4. Why is `ORDER BY price` alone not enough for paging?
5. An admin loses the role. What can they still see and do, and for how long?

## Not built on purpose

Stock (Phase 7), several pictures or uploads, product variants, category trees, reviews
(after the MVP), a record of who changed what (Phase 10 at the latest, before several
people manage a real catalog), Redis.
