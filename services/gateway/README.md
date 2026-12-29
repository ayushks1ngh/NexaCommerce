# API Gateway

The one public address of our API. It passes requests on to the services, after checking
the sign-in and how many there are. The contract is [`openapi.json`](openapi.json), the design is
in [ADR-012](../../docs/DECISIONS/ADR-012-api-gateway.md).

## Run it

Needs Node 22.12 or newer. From the repository root:

```bash
npm ci
npm run build -w packages/service-kit
cd services/gateway
cp .env.example .env    # fill in AUTH0_DOMAIN
npm run dev             # http://127.0.0.1:4000/api/v1/products
```

Then start the services you need. The [Product Service](../product/README.md) is enough to see the
shop. No Auth0 tenant yet? Use `AUTH0_DOMAIN=example.invalid`. What needs no sign-in works.

In `apps/web/.env.local`, set `API_URL=http://127.0.0.1:4000`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests with stand-ins for the services. Needs no database |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after the contract of a service changed |

**A service has a new route?** Run `npm run openapi` there, and then here. Look at what changed: that is
now public. Routes under `/internal/` never are.

**A new service?** Add it to `src/services.ts` too, and its address to `.env.example`.

## Rules it keeps

- What isn't in the contract doesn't exist. Reading without sign-in is possible on four routes, and
  a test names them.
- It never decides who may do what. That is for the service, which checks the token again.
- It passes on only the headers our API uses.
- It never repeats a request, and never passes on half an answer.
- Tokens, searches and people stay out of the log.

## When something is wrong

| Answer | Cause |
|---|---|
| 404 for a route that exists | It isn't in `openapi.json` here. Run `npm run openapi` |
| 429 | More than `REQUESTS_PER_MINUTE`. `Retry-After` says when to come back. If it hits all visitors of the shop, `WEB_SERVER_ADDRESSES` is wrong |
| 502 | The service isn't running, or its address in `.env` is wrong |
| 503 `IDENTITY_UNAVAILABLE` | Auth0 can't be reached to check tokens |
| 504 | The service took too long. A change may have been made all the same |

The log line `service didn't answer` names the service. All services log the same request ID, which
the caller gets as `x-request-id`.
