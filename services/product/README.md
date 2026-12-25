# Product Service

Owns the catalog: products and categories. Everybody may read what is published;
staff prepare and publish it. The contract is [`openapi.json`](openapi.json), the
design is in [ADR-007](../../docs/DECISIONS/ADR-007-catalog-and-shared-kit.md).

## Run it

Needs Node 22.12 or newer and Docker. From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/product
cp .env.example .env    # fill in AUTH0_DOMAIN
npm run migrate
npm run seed            # a few sample products; safe to repeat
npm run dev             # http://127.0.0.1:4002/v1/products
```

No Auth0 tenant yet? Use `AUTH0_DOMAIN=example.invalid`. The public catalog works;
the staff routes don't.

If your local database is older than this service, add its databases first:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh
```

To show the catalog in the storefront, set `PRODUCT_SERVICE_URL=http://127.0.0.1:4002`
in `apps/web/.env.local`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL, in a separate database that is emptied each time |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |

## Rules it keeps

- Public routes only ever return published products. A draft is a 404, the same as
  a product that doesn't exist.
- Writing needs `products:write`. Showing something to customers needs
  `products:publish` as well.
- With `If-Match`, a change is refused (412) if somebody else was faster.
- Prices are exact decimals above zero, in USD.
- A picture needs a description. A category with products can't be deleted.
- It knows nothing about stock. That will belong to the Inventory Service.
