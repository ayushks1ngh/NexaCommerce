# Notification Service

Tells customers what happened to their orders. It learns that from [events](../../docs/EVENTS.md).
The contract is [`openapi.json`](openapi.json), the design is in
[ADR-011](../../docs/DECISIONS/ADR-011-events.md).

It doesn't send email. Customers see their messages under **Account → Messages**.

## Run it

Needs Node 22.12 or newer, Docker, an API in Auth0
([setup](../../docs/AUTH0_SETUP.md#5-api-for-the-services)), and the running
[User Service](../user/README.md). From the repository root:

```bash
docker compose -f infrastructure/local/compose.yaml up -d --wait
npm ci
npm run build -w packages/service-kit
cd services/notification
cp .env.example .env    # fill in AUTH0_DOMAIN
npm run migrate
npm run dev             # http://127.0.0.1:4006/health/ready
```

If your local database is older than this service, first run
`docker compose -f infrastructure/local/compose.yaml exec postgres /docker-entrypoint-initdb.d/create-databases.sh`.

The [Order Service](../order/README.md) sends events when its `BROKER_URL` is set. To show messages in the
storefront, set `NOTIFICATION_SERVICE_URL=http://127.0.0.1:4006` in `apps/web/.env.local`.

## Work on it

| Command | What it does |
|---|---|
| `npm test` | Tests against the real PostgreSQL and RabbitMQ, each in a separate place for tests. Not while the end-to-end tests run: they use the same queue |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run openapi` | Writes the contract again after a route or schema changed |
| `npm run db:generate -- --name what_changed` | Writes a migration after `src/db/schema.ts` changed. Read the SQL before committing it |
| `npm run dead-letters -- list` | Shows events that were put aside |

## Rules it keeps

- An event becomes one message, however often it arrives.
- Messages are sorted by when it happened, not by when it was heard.
- An event leaves the queue only after the message is stored.
- Customers see their own messages only. Marking as read affects only those they were shown.
- Names, addresses and event contents stay out of the log.

## When something is wrong

- **`events were put aside`** in the log: handling them failed nine times, or they weren't as
  agreed. `event not handled` or `event isn't as agreed` has the event's ID. Correct the cause, then:

  ```bash
  npm run dead-letters -- list          # what and why
  npm run dead-letters -- retry         # all once more, or one: retry <id>
  npm run dead-letters -- drop <id>     # delete one for good
  ```

  Sending an event again that was handled after all does no harm.
- **`broker can't be reached`:** it keeps trying. Messages that exist are still shown.
- **No messages arrive:** does the Order Service log `BROKER_URL is not set` or
  `events are waiting to be sent`? Then they are still in its table `outbox`.
- **Messages can't be shown, although the service runs:** the User Service is needed to know who
  is asking.
