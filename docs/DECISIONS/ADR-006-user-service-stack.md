# ADR-006: Service stack, API tokens and local databases

- **Status:** ACCEPTED; implemented in `services/user` and `infrastructure/local`
- **Date:** 2026-12-25

## Context

The User Service is the first backend service. Phase 3 has to choose a framework,
a data tool and a migration tool, and decide how the web app proves to a service
who is calling. Later services will copy what works here.

## Decision

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Framework | Fastify 5 | Express, NestJS, Hono | Schema validation, logging and request testing are built in. NestJS adds a second architecture to learn |
| Schemas | TypeBox | Zod | It *is* JSON Schema, so one definition checks requests, limits responses and becomes the OpenAPI contract |
| Data tool | Drizzle with SQL migrations | Prisma, plain SQL | Queries stay close to SQL and are type-checked. Migrations are readable SQL files |
| Token check | `jose` | Auth0's Express library | Small, framework-independent |
| Local database | One PostgreSQL in Docker, one database and two accounts per service | A server per service | Cheap, and still separate: other services' accounts can't connect |

Each service has its own `package.json`. No shared package yet: with one service
there is nothing to share.

### Tokens

- With `AUTH0_AUDIENCE` set, signing in also yields an access token for the API.
  The web server sends it to the service. It never reaches the browser.
- The service checks signature, algorithm (RS256 only), issuer, audience and expiry
  itself, for every request. Permissions come from the token.
- **Only the proxy and form actions renew the token.** Pages can't store cookies,
  and refresh tokens work once, so a page that renewed one would sign the person out.
- If Auth0's keys can't be downloaded, the answer is 503. A 401 would send every
  customer to sign in again during an outage.

### Data

- `sub` is mapped to our own user ID on the first request. Other services will only
  ever know that ID, so changing the identity provider stays possible.
- The running service can't change tables. Migrations use a separate account.
- Rules across rows (one default address, 20 at most) are kept by locking the
  person's row, and the single default also by a unique index.

## Consequences

- The web app works without the service: the account page says what is missing.
- A service can't see a removed permission until the access token expires. Keep its
  lifetime short, an hour or less. Suspension works at once, because the service
  looks it up.
- Suspension covers this service only. Others need to check it when they exist
  (Phase 5 onwards).
- There is no rate limit yet. The service must not be reachable from the internet
  until the gateway (Phase 10) or its own limit exists.

## Revisit when

A second service needs the same token check and error format: then move them into a
shared package. Or if Drizzle's migrations can't express a change safely.
