# NexaCommerce API Contract Baseline

- **Document status:** ACTIVE baseline
- **Implementation status:** User, Product, Cart, Order, Inventory and Notification Service IMPLEMENTED (public contract: `services/gateway/openapi.json`); the rest NOT YET IMPLEMENTED
- **Scope:** Contract conventions and restrained endpoint outline; not a complete OpenAPI specification
- **Last reviewed:** 2026-12-30

## 1. Principles

1. Model business resources and workflows, not database tables.
2. Use JSON over HTTPS and clear REST semantics initially.
3. Keep contracts consistent while services retain ownership and autonomy.
4. Validate at trust boundaries and return machine-readable, safe errors.
5. Make retry-prone operations idempotent.
6. Paginate collections and constrain expensive queries.
7. Evolve compatibly; document and test contracts before consumers depend on them.
8. Do not expose internal service endpoints directly to public clients in the target architecture.

Clients use the gateway (ADR-012). It publishes what the services have under `/v1/` as `/api/v1/`, and nothing else.

## 2. Conventions

### 2.1 URLs

- Public base: `/api/v1`, at the gateway. The services themselves use `/v1`, as in the tables below.
- Lowercase plural nouns: `/products`, `/orders/{orderId}`.
- Use opaque stable IDs, not mutable names, in paths.
- Nest only when ownership/context is clear: `/users/me/addresses`.
- Workflows that are not natural CRUD use explicit action resources, for example `/orders/{id}/cancellations` rather than RPC-like verbs.
- Query parameter names use `camelCase`; JSON properties use `camelCase`; timestamps use UTC RFC 3339.
- Money is represented as `{ "amount": "19.99", "currency": "USD" }` until a shared contract chooses minor-unit representation. Floating-point values are forbidden.

### 2.2 Methods

| Method | Use | Idempotent expectation |
|---|---|---|
| `GET` | Read resource/collection | Yes |
| `POST` | Create resource or submit command | No by default; require idempotency for checkout/payment operations |
| `PUT` | Full replacement where supported | Yes |
| `PATCH` | Partial constrained update | Idempotent for the same document where practical |
| `DELETE` | Delete/deactivate where policy permits | Yes |

### 2.3 Success status codes

- `200 OK`: successful read/update/action with body.
- `201 Created`: resource created; include `Location` when externally addressable.
- `202 Accepted`: asynchronous work accepted but not complete.
- `204 No Content`: successful operation with no response body.

### 2.4 Error status codes

- `400` malformed syntax/parameters; `401` missing or invalid authentication; `403` authenticated but not authorized; `404` resource absent or deliberately concealed; `409` state/version/idempotency conflict; `412` failed precondition; `422` semantically invalid input; `429` rate limited; `500` unexpected failure; `502/503/504` dependency/unavailable/timeout conditions.
- Do not use `200` for errors or reveal stack traces, secrets, internal hostnames, or sensitive records.

### 2.5 Error format

Use `application/problem+json` aligned with RFC 9457:

```json
{
  "type": "about:blank",
  "title": "Request validation failed",
  "status": 422,
  "code": "VALIDATION_ERROR",
  "detail": "One or more fields are invalid.",
  "traceId": "opaque-correlation-id",
  "errors": [
    { "field": "price.amount", "code": "INVALID_MONEY", "message": "Enter a valid non-negative amount." }
  ]
}
```

`code` is stable for consumers; `detail` and field messages are human-readable and safe. `traceId` supports diagnostics but reveals no topology. `type` is `about:blank`, which RFC 9457 defines for problems without a documentation page.

### 2.6 Limits and timeouts

At the gateway, for every route:

| | Limit | Answer |
|---|---|---|
| Requests | 600 a minute per address, and per signed-in person | `429 TOO_MANY_REQUESTS`, with `Retry-After` |
| Content | 16 KB, JSON only | `413`, `415` |
| Time | 2.5 seconds; `POST /orders` 9 seconds | `504 SERVICE_TIMEOUT` |
| Service away | | `502 SERVICE_UNAVAILABLE` |

After `502` or `504`, a change may have been made or not. Repeat it with the same
`Idempotency-Key`, or look first.

## 3. Validation and concurrency

- Reject unknown or immutable fields where accepting them could hide client errors or mass-assignment risks.
- Define length, format, range, enum, and collection limits in a future OpenAPI contract; normalize only when semantics are unambiguous.
- Validate business rules in the owning service even if the UI already validates them.
- Use ETags/version fields with `If-Match` for admin updates where lost updates matter; return `409` or `412` consistently.
- `POST /orders` and payment-affecting writes require an `Idempotency-Key`; same key plus different payload is a conflict. The key is stored with the order, so it never expires.

## 4. Authentication and authorization

- Public catalog reads may be anonymous. Customer, checkout, and admin APIs require `Authorization: Bearer <access-token>` issued by Auth0 for the expected API audience.
- Every receiving service validates signature through cached JWKS, issuer, audience, expiry/not-before, algorithm, and required scopes/permissions. Authentication is never inferred from user-supplied IDs.
- Prefer `/users/me` and derive the subject from the token. For resources such as orders, enforce ownership server-side.
- Admin endpoints require explicit permissions such as `products:write`, not merely a hidden admin page.
- Service-to-service credentials and authorization are separate from customer tokens; the mechanism is a later security decision.
- Tokens and personal/payment data must not be logged. The gateway limits requests per address and per person: 429 with `Retry-After`.

## 5. Collections

### Pagination

Cursor pagination is the recommended default for changing/high-volume collections:

`GET /products?limit=20&cursor=<opaque>`

```json
{ "items": [], "page": { "nextCursor": null, "hasMore": false } }
```

`limit` has documented defaults and caps. Offset pagination may be used for small admin lists when stable ordering and cost are acceptable.

### Filtering, searching, and sorting

- Explicit allowlists only: for products `category` (its slug), `minPrice`, `maxPrice`, and for staff `status`. `availability` waits for the Inventory Service.
- Search uses `q=<term>` with documented matching behavior; it is not promised as a search-engine query language.
- Sort uses `sort=price` or `sort=-publishedAt`; stable tie-break by ID.
- Invalid/unsupported filters and sort fields return `400`, rather than being silently ignored.

## 6. Versioning

- Start with path major version `/api/v1` at the public boundary.
- Additive optional fields are normally backward compatible. Never repurpose fields or enum meanings.
- Breaking changes require a new major version, migration/deprecation window, usage evidence, and an ADR.
- Internal event schemas have independent explicit versions; API versioning does not version database schemas.
- A machine-readable OpenAPI description and consumer contract checks are deliverables of service implementation phases, not Phase 0.

## 7. Initial endpoint outline

Except for the User, Product, Cart, Order, Inventory and Notification Service, all entries are **PLANNED** and **NOT YET IMPLEMENTED**. Names and ownership are preliminary; implementation phases must narrow and specify request/response schemas.

### User Service (implemented)

The exact contract is `services/user/openapi.json`.

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/users/me` | Customer | Read application profile linked to Auth0 subject |
| `PATCH /v1/users/me` | Customer | Update permitted profile fields |
| `GET/POST /v1/users/me/addresses` | Customer | List/create own addresses |
| `GET/PATCH/DELETE /v1/users/me/addresses/{addressId}` | Customer | Manage own address |
| `GET /v1/admin/users` | `users:read` | Search application profiles |
| `PATCH /v1/admin/users/{userId}/status` | `users:write` | Suspend/restore application access; not Auth0 credentials |

### Product Service (implemented)

The exact contract is `services/product/openapi.json`.

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/products` | Public | Browse/search/filter published products |
| `GET /v1/products/{idOrSlug}` | Public | View a published product |
| `GET /v1/categories` | Public | List browsable categories |
| `GET/POST /v1/admin/products` | `products:write` | List all products/create a draft |
| `GET/PATCH /v1/admin/products/{productId}` | `products:write` | Read/update product including unpublished state; `If-Match` guards against overwriting |
| `POST /v1/admin/products/{productId}/publication` | `products:publish` | Apply an explicit publish/unpublish transition |
| `GET/POST /v1/admin/categories` | `products:write` | List/create categories |
| `PATCH/DELETE /v1/admin/categories/{categoryId}` | `products:write` | Change a category, or delete an empty one |

Review endpoints are post-MVP and may remain in Product Service initially: `GET /v1/products/{id}/reviews`, `POST /v1/products/{id}/reviews`, and permitted update/moderation routes. Split only if responsibility/scale warrants it.

### Cart Service (implemented)

The exact contract is `services/cart/openapi.json`.

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/carts/current` | Customer | Get active cart |
| `PUT /v1/carts/current/items/{productId}` | Customer | Set how many of a product are in the cart; safe to repeat |
| `DELETE /v1/carts/current/items/{productId}` | Customer | Remove a product |
| `DELETE /v1/carts/current` | Customer | Clear active cart |

Cart responses show estimated values. Checkout is authoritative and revalidates product/stock.

### Order Service (implemented)

The exact contract is `services/order/openapi.json`. Payments are fake until Phase 8.

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/checkout` | Customer | What ordering the current cart costs now |
| `POST /v1/orders` | Customer + `Idempotency-Key` | Order the current cart, at the total the customer saw |
| `GET /v1/orders` | Customer | Own orders, the newest first |
| `GET /v1/orders/{orderId}` | Owner | One order with its history |
| `GET /v1/admin/orders` | `orders:read` | Find orders by reference or status |
| `GET /v1/admin/orders/{orderId}` | `orders:read` | One order, with who changed it |
| `POST /v1/admin/orders/{orderId}/transitions` | `orders:write` | Mark as shipped or delivered |

Cancellation/refund endpoints are post-MVP and require policy/state-machine design.

### Inventory Service (implemented)

The exact contract is `services/inventory/openapi.json`. "Internal" routes need the service key (ADR-010).

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/stock?ids=` | Public | In stock, only a few left, or sold out |
| `GET /v1/admin/stock?ids=` | `inventory:read` | Exact numbers |
| `GET /v1/admin/stock/{productId}` | `inventory:read` | One product with its latest changes |
| `POST /v1/admin/stock/{productId}/adjustments` | `inventory:write` + `Idempotency-Key` | Add or take away stock, with a reason |
| `GET /internal/stock?ids=` | Internal | Exact numbers for the checkout |
| `PUT /internal/reservations/{orderId}` | Internal | Hold stock for an order; safe to repeat |
| `POST /internal/reservations/{orderId}/commit` | Internal | The order is paid; safe to repeat |
| `POST /internal/reservations/{orderId}/release` | Internal | The order won't happen; safe to repeat |
| `GET /internal/reservations?heldForSeconds=` | Internal | What has been held for a while |

### Payment Service

| Method/path | Access | Purpose |
|---|---|---|
| `POST /v1/payments` | Internal + idempotency | Create payment attempt for an order |
| `GET /v1/payments/{paymentId}` | Internal/authorized support | Read payment status, never card data |
| `POST /v1/payment-webhooks/{provider}` | Signed provider call | Receive and idempotently process provider event |

Public payment UI integration depends on provider. Refunds are post-MVP.

### Notification Service (implemented)

The exact contract is `services/notification/openapi.json`. It receives the events in `docs/EVENTS.md`.

| Method/path | Access | Purpose |
|---|---|---|
| `GET /v1/notifications` | Customer | Own messages, the latest first, and how many are unread |
| `POST /v1/notifications/read` | Customer | Mark the named ones as read; safe to repeat |

## 8. Contract governance

Each implemented endpoint must add: owner, threat considerations, request/response schema, examples, authorization rule, idempotency/concurrency behavior, error codes, rate/size limits, tests, and deprecation policy. Contract changes and event schemas are reviewed with consumers; database models never become the public contract by accident.
