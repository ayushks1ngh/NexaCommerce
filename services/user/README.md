# User Service

Owns customer profiles and addresses. Auth0 says who somebody is; this service
keeps what the shop needs to know about them. The contract is
[`openapi.json`](openapi.json), the design is in
[ADR-006](../../docs/DECISIONS/ADR-006-user-service-stack.md).

## Run it

Needs Node 22.12 or newer, Docker, and an API in Auth0
([setup](../../docs/AUTH0_SETUP.md#5-api-for-the-services)). From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/user
cp .env.example .env    # fill in AUTH0_DOMAIN
npm run migrate
npm run dev             # http://127.0.0.1:4001/health/ready
```

To show it in the storefront, set `AUTH0_AUDIENCE` and
`USER_SERVICE_URL=http://127.0.0.1:4001` in `apps/web/.env.local`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL, in a separate database that is emptied each time |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |

## Rules it keeps

- A person only ever reaches their own data. Somebody else's address is a 404,
  the same as one that doesn't exist.
- Whoever has addresses has exactly one default, and at most 20 addresses.
- A suspended account gets 403 everywhere. Suspending needs `users:write` and a
  reason, and is recorded.
- Logs have the route, status and request ID. Never names, addresses, emails,
  search text or tokens.

## If something fails

| You see | Cause |
|---|---|
| `401` with a token that looks fine | `AUTH0_AUDIENCE` differs from the token's, or it is an ID token. The log has the reason |
| `503 IDENTITY_UNAVAILABLE` | Auth0's signing keys can't be downloaded. Check `AUTH0_DOMAIN` and the network |
| `503` from `/health/ready` | The database can't be reached |
| `500` with "relation does not exist" (code `42P01` in the log) | `npm run migrate` wasn't run |
