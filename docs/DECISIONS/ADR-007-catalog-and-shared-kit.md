# ADR-007: Catalog design, caching and the shared service kit

- **Status:** ACCEPTED; implemented in `services/product`, `packages/service-kit` and `apps/web`
- **Date:** 2026-12-25

## Context

The Product Service is the second service, and the first that visitors use without
signing in. It needs search, a way to prepare products before customers see them,
and the token check the User Service already had.

## Decision

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Shared code | A workspace package, `service-kit` | Copies, a published package | Two copies of a token check will differ one day. Nothing outside this repository needs it |
| Public routes | Listed by name; every other route needs a token | Marking routes as protected | Forgetting to list a route closes it. Forgetting to protect one would open it |
| Drafts | Separate public queries and response schemas | One route that hides fields | A draft can't leak through a forgotten condition in one shared path |
| Search | PostgreSQL full-text search | A search engine | Fast enough (below), and nothing more to run |
| Paging | Cursor with sort value and ID | Offset | Products added meanwhile don't shift the pages |
| Two editors | A version number and `If-Match` | The last one wins, locks | Nobody's work disappears unnoticed, and nobody has to unlock anything |
| Pictures | An `https` address and a description | Uploads | A media pipeline is its own project |
| Cache | Next's own, one minute, dropped after a change | Redis | See the measurements |

### Measurements

Median of 15 queries on 100,000 products, on a development machine, from the service
code to the local database and back:

| Query | Time |
|---|---|
| First page, or a page 4,000 products in | 2 ms |
| By price, by category, or a price range | 2 ms |
| Search with many hits | 2 ms |
| Search with one hit or none | 26–32 ms |
| One product | 1 ms |

So a cache server isn't justified. ADR-004 asks for evidence first.

## Consequences

- A withdrawn product can stay visible for up to a minute on another web server or in
  a shared cache. Checkout must check price and publication again (Phase 6).
- **A missing product is a "soft 404".** Next sends the start of the page before it
  knows whether the product exists, so browsers get status 200 with a `noindex` tag.
  Simple crawlers get a real 404. A lookup before every page view would fix the status,
  and slow every product page down for it.
- Pictures load from other sites, which see visitors' IP addresses, but not which page
  they were on.
- A change to `service-kit` affects every service. All their tests run together.
- Search knows English word forms only.

## Revisit when

Rare searches get slow for customers, a second language or currency is needed, or
staff need to upload pictures.
