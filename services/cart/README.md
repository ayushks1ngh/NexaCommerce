# Cart Service

Keeps what signed-in customers want to buy. It decides neither prices nor whether
something is for sale; it asks the Product Service. The contract is
[`openapi.json`](openapi.json), the design is in
[ADR-008](../../docs/DECISIONS/ADR-008-cart.md).

## Run it

Needs Node 22.12 or newer, Docker, the
[Product Service](../product/README.md) and an API in Auth0
([setup](../../docs/AUTH0_SETUP.md#5-api-for-the-services)). From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/cart
cp .env.example .env    # fill in AUTH0_DOMAIN
npm run migrate
npm run dev             # http://127.0.0.1:4003/health/ready
```

If your local database is older than this service, first run
`docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh`.

To show it in the storefront, set `AUTH0_AUDIENCE` and
`CART_SERVICE_URL=http://127.0.0.1:4003` in `apps/web/.env.local`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL, in a separate database that is emptied each time |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |

## Rules it keeps

- The cart is always that of the person in the token. No address names another one.
- Quantities are set, not added, so a repeated request changes nothing.
- 1 to 20 of a product, 50 different products.
- With `If-Match`, a change is refused (412) if the cart changed since.
- A withdrawn product stays visible but isn't in the total. Only removing it works.
- Without the Product Service, a cart shows the last seen prices and says so. Its
  quantities can change, but nothing new can be added.
- Carts are deleted 90 days after the last change. The running service checks hourly.
