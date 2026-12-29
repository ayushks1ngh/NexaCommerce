# NexaCommerce Data Architecture

- **Document status:** ACTIVE baseline
- **Implementation status:** User, Product, Cart, Order and Inventory Service IMPLEMENTED (`services/*/src/db/schema.ts`); the rest NOT YET IMPLEMENTED
- **Design maturity:** For the other services, preliminary entity outlines
- **Last reviewed:** 2026-12-25

## 1. Principles

1. A service is the authority for its business data and invariants.
2. Other services use its API or published events, never its tables.
3. Transactions are local to one service database; cross-service consistency is explicit and generally eventual.
4. Persist only data needed for product, legal, security, or operational purposes.
5. Schema changes are versioned, reviewed, tested, observable, and reversible/forward-recoverable.
6. PostgreSQL is the durable relational system of record. Redis is not a source of truth.

“Database per service” means logical ownership and isolated credentials. During early local learning, separate databases may share one PostgreSQL server/cluster to control cost. Separate physical clusters are an operational choice, not a prerequisite for ownership.

## 2. Ownership and boundaries

| Owner | Durable data | Does not own |
|---|---|---|
| Auth0 | Credentials, identity-provider records, authentication factors | Commerce profile, addresses, orders |
| User Service | Application user profile, Auth0 subject mapping, addresses, application status | Passwords, order records |
| Product Service | Products, categories, product publication, preliminary reviews | Stock counts, carts, orders |
| Cart Service | Active carts and cart items | Authoritative product price/stock |
| Order Service | Orders, order-item snapshots, checkout workflow/state history | Product master, inventory ledger, payment-provider truth |
| Inventory Service | On-hand/reserved quantities, reservations, adjustment ledger | Product descriptions, orders |
| Payment Service | Payment attempts/status, provider references, processed webhook IDs | Raw card data, order line items |
| Notification Service | Messages to customers, and whether they were read | User identity, order truth |

Boundaries may evolve. A capability can begin as a module and later receive an isolated deployment/database, but ownership must remain unambiguous.

## 3. Transactional and cross-service consistency

A local transaction can atomically update only the owning service’s records. Foreign IDs across services are logical references, not cross-database foreign keys. Services may keep explicitly labeled, event-fed read models for display/queries; those copies are not authoritative.

Checkout requires a workflow rather than a distributed database transaction:

1. Order captures validated product/price/address snapshots.
2. Inventory holds the stock for the order; repeating the request is safe.
3. Payment creates an idempotent provider attempt.
4. Success commits the order/reservation; failure releases stock; unknown outcomes remain pending and are reconciled.
5. Retries, duplicate messages/webhooks, and process crashes must be safe.

The exact ordering is decided during Order/Inventory/Payment design after provider semantics are known. Events leave through a transactional outbox (ADR-011). Two-phase commit is not planned.

## 4. Preliminary entities

Fields are conceptual and may evolve. All durable entities normally have opaque `id`, timestamps, and a concurrency/version strategy. Personal and audit fields require retention/access review.

### User — User Service

- Auth0 subject (unique external identity key), display name, email copy if required, email verification projection if required, locale, application status, created/updated timestamps.
- Auth0 remains authoritative for credentials and core identity claims. Decide how provider profile changes synchronize.
- Do not make email the immutable cross-service identifier.

### Address — User Service

- User ID, recipient name, address lines, locality, administrative area, postal code, country code, phone only if fulfillment requires it, default flags.
- Validate according to initially supported markets; orders store an immutable address snapshot.
- “Delete” may remove it from future selection while retained order snapshots remain under order policy.

### Product — Product Service

- SKU (unique business key), name, slug, description, price amount/currency, draft/published status, one picture (address and description), one category, timestamps/version. Attributes, several pictures and several categories wait for a need.
- Inventory is not stored as an authoritative product field. Everything a customer sees is required from the start, so any draft can be published.

### Category — Product Service

- Name, slug, display order. A flat list; a hierarchy waits for a catalog that needs one.
- Can't be deleted while products use it.

### Review — Product Service initially, post-MVP

- Product ID, author’s logical user ID, order/order-item evidence reference, rating, title/body, moderation/publication status, timestamps/version.
- One eligible review per purchased item/product rule and deletion/moderation policy are TBD.
- Split to a dedicated capability only if moderation, ownership, or scale becomes independently complex.

### Cart — Cart Service

- The owner is the `sub` of the access token (ADR-008). One cart per person, with a version and timestamps.
- Deleted 90 days after the last change.
- No status: an order takes a snapshot, then empties the cart.

### CartItem — Cart Service

- Cart ID, product ID (together the key), quantity from 1 to 20, name and price as last seen, time added.
- Name and price are for display only. Checkout asks the Product Service again.
- At most 50 different products in a cart.

### Order — Order Service

- The customer's ID from the User Service and the `sub` of their token (ADR-009), a reference for people (`NX-…`), one status for payment and delivery, currency, subtotal, shipping, total, a copy of the address, the payment method, timestamps/version.
- The idempotency key with a hash of the request, unique per person. Cart ID and version, unique among orders that weren't declined.
- The database checks that the total adds up and that the status is a known one.
- `order_events` has one row per status change: when, and by whom. Rows are only added.
- `outbox` has the events for other services, written in the same transaction as the change. Sent ones are deleted after 30 days.
- `fake_payments` is the memory of the fake payment provider, until Phase 8.

### OrderItem — Order Service

- Order ID and position, product ID, SKU and name, quantity, unit price, line total.
- Snapshot fields preserve what was purchased even when the catalog changes.

### Inventory — Inventory Service

- `stock`: product ID, how many there are (`on_hand`), how many of those are promised to orders (`reserved`). The database refuses to promise more than there are.
- Available is `on_hand - reserved`. A product without a row has none.
- `movements`: one row per change of `on_hand`, with the reason, the person or order, and the number afterwards. Rows are only added, and add up to `on_hand`.

### Inventory reservation (supporting entity)

- The order's ID, status (`held`, `committed`, `released`), time it was held; its products and quantities.
- No expiry. The Order Service settles what is held for long (ADR-010). Every step can be repeated.

### Notification — Notification Service

- The event's ID as the key, so that a repeated event changes nothing. The customer's ID from the User Service, what happened, the order's ID and reference, when it happened, when it was read.
- No names, addresses or email.

### Payment — Payment Service

- Order ID logical reference, provider, opaque provider payment reference, amount/currency, attempt/status, idempotency key, failure category (sanitized), timestamps/version.
- Store no PAN, CVV, raw provider secret, or unnecessary provider payload. Retain only safe metadata needed for reconciliation/support.

### Processed provider event (supporting entity)

- Provider event ID, payload hash/metadata as allowed, processing status/timestamps.
- Enforces webhook deduplication and supports reconciliation without storing prohibited data.

## 5. Relationships across services

- Use immutable opaque IDs in API/event contracts; an owning service validates referenced resources where required.
- No joins, foreign keys, views, triggers, shared ORM models, or shared database credentials across service boundaries.
- Composite screens are assembled through API composition or purpose-built read models. Avoid synchronous call chains for every field.
- Events carry the minimum stable facts consumers need, not entire internal rows. Consumers tolerate duplicate, delayed, and out-of-order delivery.
- Deletion and identifier remapping propagate through explicit policy/events; they are not cascading database deletes.

## 6. Migrations

- Each service owns an ordered migration history and runs migrations using a separately privileged deployment identity.
- Review generated SQL even if an ORM tool creates it. Test against realistic data volume and restore copies.
- Prefer expand/migrate/contract: add compatible structures, deploy compatible code, backfill observably, then remove old structures after all readers move.
- Avoid long blocking table rewrites. Define rollback or forward-fix strategy and backup checkpoints for risky changes.
- Never edit an already-applied production migration; append a corrective migration.
- Tool: Drizzle, with committed SQL files (ADR-006).

## 7. Backups and recovery

Before production:

- Choose service-specific RPO/RTO from business impact; do not claim values before deployment/provider choices.
- Enable encrypted automated backups and point-in-time recovery where justified, with access separated from normal service credentials.
- Document restore order and external reconciliation for orders/payments/inventory.
- Run and record restore exercises in a non-production environment. A successful backup job alone does not prove recoverability.
- Ensure deletion/retention requirements also apply to backups, logs, event payloads, and cache copies.

## 8. Indexing and query design

- Index primary/unique keys and measured access paths such as Auth0 subject, SKU/slug, order customer plus creation time, provider reference, held reservations, and idempotency keys.
- Composite index order follows filter/sort behavior. Partial indexes may support active/published records.
- Every index has write/storage cost. Use query plans and representative data; do not index every column speculatively.
- Paginate collections with deterministic ordering, cap queries, avoid N+1 access, and monitor slow queries/connection saturation.
- PostgreSQL text search is the initial recommendation; adopt a search service only after relevance/scale evidence.

## 9. Redis and cached/ephemeral data

Redis is **PLANNED but not required initially**. Appropriate candidates include short-lived catalog cache entries, rate-limit counters, sessions only if the chosen frontend pattern requires them, and coordination with carefully defined semantics. It must not be authoritative for orders, payments, inventory, or user profiles. Every cache needs ownership, key/version conventions, TTL, invalidation/failure behavior, memory bounds, and sensitive-data review. See ADR-004.

## 10. Retention and privacy

Retention depends on target jurisdiction and business policy and is an open decision. Before real data:

- Classify profile/address, order, payment metadata, audit, telemetry, event, and backup data.
- Define purpose, legal basis where applicable, access, retention, deletion/anonymization, and legal-hold behavior by class.
- Minimize replicated personal data and event payloads; redact logs and traces.
- Preserve financial/order facts only as required while separating or anonymizing customer-identifying fields when policy permits.
- Test subject-access/deletion workflows across service boundaries before public launch.

## 11. Decisions deferred to implementation

Exact money representation, isolation/locking details of later services, RPO/RTO, retention durations, and provider-specific payment fields remain **PROPOSED/TBD**. ADR-006 decided the query tool, the migration runner, database naming (`<service>_service`) and IDs (random UUIDs). They require phase-specific ADRs or contract updates; this document is not permission to generate schemas ahead of those decisions.
