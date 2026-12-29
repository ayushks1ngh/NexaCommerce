# Order Service

Turns a cart into an order, and keeps it. The contract is [`openapi.json`](openapi.json),
the design is in [ADR-009](../../docs/DECISIONS/ADR-009-orders.md).

**Payments are fake.** The customer picks how the payment ends, and no money moves. The
checkout shows Razorpay as a preview only. The Payment Service (Phase 8) will change that.

## Run it

Needs Node 22.12 or newer, Docker, an API in Auth0
([setup](../../docs/AUTH0_SETUP.md#5-api-for-the-services)), and the running
[User](../user/README.md), [Product](../product/README.md), [Cart](../cart/README.md) and
[Inventory Service](../inventory/README.md). From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/order
cp .env.example .env    # fill in AUTH0_DOMAIN, and SERVICE_KEY as in the Inventory Service
npm run migrate
npm run dev             # http://127.0.0.1:4004/health/ready
```

If your local database is older than this service, first run
`docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh`.

To show it in the storefront, set `ORDER_SERVICE_URL=http://127.0.0.1:4004` in
`apps/web/.env.local`, next to the addresses of the other services.

With `BROKER_URL` set, the service tells others what happens to orders
([events](../../docs/EVENTS.md)). Without it, or while RabbitMQ is away, ordering works all the same
and the events wait in the table `outbox`.

`SETTLE_AFTER_SECONDS` (30 if not set) is how old an unanswered payment must be before the
service asks the provider about it, and how long stock may be held before the service checks
what became of the order. It must be longer than ordering can take.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL, in a separate database that is emptied each time |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |

## Rules it keeps

- One `Idempotency-Key`, one order, however often the request arrives.
- A cart can be ordered once in each state. After a declined payment, it can be tried again.
- Nothing is ordered at a total the customer didn't see.
- An order keeps its own copy of names, prices and address. Only its status changes.
- Stock is held before paying, sold when the payment is approved, and given back when it is
  declined. A job repeats what failed (ADR-010).
- The order is stored before the payment starts. A payment without an answer stays open
  until the provider can tell. It is never guessed.
- Staff can mark a paid order as shipped, then as delivered. Every step is on record, with
  the person who did it.

- Every change of status comes with an event, in the same transaction: both or neither (ADR-011).

## When something is wrong

- **`events are waiting to be sent`:** the broker is away or refuses them. The lines before say
  which. They are sent when it is back; nothing has to be done by hand.
- **`no queue takes this event`:** the broker's setup lacks a binding for this type
  (`infrastructure/local/broker.json`).
- **`payment could not be settled`** or **`stock could not be settled`:** the order's ID is in the line. The
  service tries again by itself; if it stays, look at that order.

## Statuses

```mermaid
stateDiagram-v2
    [*] --> pending_payment
    pending_payment --> confirmed: payment approved
    pending_payment --> payment_failed: payment declined
    confirmed --> shipped: staff
    shipped --> delivered: staff
```
