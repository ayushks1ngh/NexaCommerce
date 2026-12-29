# ADR-012: One public address for the API

- **Status:** ACCEPTED; implemented in `services/gateway`
- **Date:** 2026-12-30

## Context

Six services have an API. The web server knew the address of each, and none of them limits how
often it is called (ADR-006). Before anything is deployed, there has to be one place that is
public, and the rest has to be able to stay private.

## Decision

A small gateway of our own, on the same stack as the services. Everything public is under
`/api/v1`, and the web server uses only that.

| Option | For | Against |
|---|---|---|
| **Our own, with Fastify** (chosen) | Checks tokens and reports errors with the same code as the services. Its routes come from their contracts. Tested like everything else | We maintain it. A bug in it is our bug |
| Envoy, Kong, Traefik, NGINX | Proven, fast, many features | Another configuration language, and the routes, the error format and the token check a second time in it |
| A cloud's gateway | Nothing to run | No cloud is chosen yet (Phase 14) |
| Routes in Next.js | Nothing new to run | Ties the API to the shop. Other clients, such as an app, would depend on the website |

### What it does

| Question | Choice | Because |
|---|---|---|
| Which routes are public? | Those in `services/gateway/openapi.json`, which is made from the services' contracts. `/internal/` is left out | One file shows everything that is public. A test fails when it is out of date, so a new route is always seen in a review |
| Signing in | Checked here, and again by the service | Strangers don't get to the services. But the gateway isn't trusted either: who gets around it gains nothing |
| Who may do what | Decided by the service only | It has the data for it |
| Headers | A list of those our API uses. All others are dropped, in both directions | Cookies, and claims such as `X-Forwarded-For` or `X-User-Id`, get nowhere |
| Addresses | Built again from the route and its values | `..`, `%2e%2e` or `\` can mean something else to the next reader |
| Too much | 600 requests a minute for each address, and for each signed-in person | Slows down guessing and mistakes. Nobody notices it in normal use |
| Too large | More than 16 KB, or not JSON | As in the services |
| Too slow | After 2.5 seconds, or 9 for placing an order: 504 | A little earlier than the web server gives up (3 and 10), so that it learns why |
| A service is away | 502, for its routes only | The shop goes on without it |
| Trying again | Never | Only the caller knows whether that is safe |
| Other websites' scripts (CORS) | Not allowed | Only our web server calls the API. Browsers never have a token |

### Our web server isn't limited by address

All visitors come from its address, so one of them could use up the limit for all.
`WEB_SERVER_ADDRESSES` says where it is, and there only each signed-in person is limited.
Passing on the visitor's address was the alternative. But the catalog is cached for everybody, so
there often is no single visitor, and that address can be made up unless something in front of
the web server guarantees it.

## Moving over

The web server was the only client, so all calls moved at once. `API_URL` replaces the six
`…_SERVICE_URL` settings in `apps/web`. The app refuses to start with an old one, instead of
showing an empty shop. The paths behind `/v1` are the same, and so are the services. Services
still call each other directly, not through the gateway.

## Consequences

- One more thing to run, and one that everything depends on. More than one copy can run: it
  stores nothing.
- Each copy counts for itself, so with three copies the limits are three times as high. A
  shared count would need Redis (ADR-004).
- Visitors of the shop who aren't signed in have no limit here. That belongs in front of
  the web server.
- Behind a load balancer, all callers would seem to have its address. Before deploying there,
  the gateway must learn which balancer to believe.
- It keeps the services private only if the network does. Locally, they listen on
  `127.0.0.1`.
- Admin routes are public too, because the web server needs them. They need permissions.
- Each request takes about 2 ms longer (measured on one computer, with stand-ins for the services).
  Checking the token once more is about 0.25 ms of that.

## Revisit when

A cloud is chosen (Phase 14): its gateway could take over the limits and the encryption. Or when a
second kind of client needs answers from several services at once.
