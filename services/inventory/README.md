# Inventory Service

Knows how many there are of each product, and holds them for orders. The contract is
[`openapi.json`](openapi.json), the design is in
[ADR-010](../../docs/DECISIONS/ADR-010-inventory.md).

## Run it

Needs Node 22.12 or newer, Docker and an API in Auth0
([setup](../../docs/AUTH0_SETUP.md#5-api-for-the-services)). From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/inventory
cp .env.example .env    # fill in AUTH0_DOMAIN and SERVICE_KEY
npm run migrate
npm run dev             # http://127.0.0.1:4005/health/ready
```

If your local database is older than this service, first run
`docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh`.

**Every product starts with none.** Until there is stock, nothing can be ordered. With the
Product Service running, `npm run sample` adds 25 of each product that is for sale. Or
change the stock of a product on its admin page.

To show stock in the storefront, set `INVENTORY_SERVICE_URL=http://127.0.0.1:4005` in
`apps/web/.env.local`. The Order Service needs the same address, and the same `SERVICE_KEY`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL, in a separate database that is emptied each time |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |

## Rules it keeps

- No more is promised than there is. The database refuses it too.
- An order gets everything it asks for, or nothing.
- Every request can be repeated without counting twice.
- Every change has a reason, and a person or an order it came from. The changes add up to
  the stock.
- Staff can't take away what is promised to orders.
- Customers see "in stock", "only 3 left" or "sold out". Exact numbers are for staff.
- Routes under `/internal/` need the service key. No person can use them.

## When something is wrong

- **Nothing can be ordered, and the Order Service logs
  `Inventory Service: UNAUTHENTICATED`:** the two services have different keys.
- **Stock stays promised:** the Order Service settles it, so check that it is running. It
  logs `stock could not be settled` with the order's ID when it can't.
- **A paid order without stock:** possible only if its stock was given back before the
  payment was recorded, and then sold to somebody else. The Order Service logs
  `stock not settled yet` with the order's reference, and doesn't try again. Add stock, then
  send `POST /internal/reservations/{orderId}/commit` with the service key.
- **Changing the key:** set the new one in both services and restart both. Ordering fails
  in between.
