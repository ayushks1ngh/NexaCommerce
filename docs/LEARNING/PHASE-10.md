# Phase 10 Learning Record — API Gateway

- **Phase status:** CODE COMPLETE. The check with a real Auth0 tenant is open, as for
  Phases 2 to 7 and 9 (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-30
- **Related:** ADR-012, `services/gateway/README.md`

## Concepts

- **Edge** — the only place that is reachable from outside. What isn't reachable can't be attacked
  from there.
- **Coarse and fine checks** — the gateway asks "is this a valid sign-in?", the service "may this
  person see this order?". Only the second needs data.
- **Defence in depth** — the service checks the token again. If somebody gets past the gateway,
  nothing is open.
- **Allowlist** — naming what may pass. What nobody thought of stays outside.
- **Rate limit** — by address before the sign-in is checked, by person after it. Each covers what
  the other can't.
- **Timeouts from outside to inside** — each caller waits a little longer than the one it calls.
  Otherwise the inner answer comes when nobody is listening any more.
- **BFF** — a backend for one frontend. The Next.js server is ours: it keeps the tokens, and the
  browser never calls the API.

## Things that went wrong, and why

- **`/api/v1/products/` was a product without a name.** The router accepts an empty place in an
  address. The service would have refused it, but a test for "nothing at any other address" found it.
- **Plain text was accepted.** Fastify reads JSON and plain text unless told otherwise. No test
  noticed when that line was removed on purpose, so there is one now.
- **A test asked for something the shop never does.** It sent an empty second address line. The form
  turns that into "none"; the API refuses it, as it should.

## Questions to be able to answer

1. Why does the service check the token if the gateway did?
2. What could `GET /api/v1/products/..%5c..%5cinternal%5cstock` do with a careless gateway?
3. Why does the gateway not repeat a failed `GET`? And why especially not a `POST /orders`?
4. An order answers 504. Was it placed? How does the shop find out? (ADR-009)
5. Why isn't the web server limited by its address?
6. Three copies of the gateway run. How many requests a minute can one person make?

## Not built on purpose

Combining answers of several services, caching, a count shared between copies, CORS, API keys for
others, encryption (TLS; that comes with the deployment, Phase 14), traces with OpenTelemetry
(Phase 15).
