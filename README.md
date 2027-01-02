# NexaCommerce

A learning-focused, production-oriented e-commerce platform, built incrementally
so each capability teaches the engineering concept behind it. "Production-oriented"
describes design intent and engineering discipline — **not** a claim that the system
is production-ready.

## Current status

- **Phase 0 — Product & architecture foundation:** COMPLETE (documentation only).
- **Phase 1 — Next.js frontend foundation:** COMPLETE (accessible storefront).
- **Phase 2 — Auth0 authentication:** CODE COMPLETE (sign-in, account page, admin role);
  closes after one sign-in with a real Auth0 tenant. See `docs/AUTH0_SETUP.md`.
- **Phase 3 — User Service:** CODE COMPLETE (profiles and addresses, with its own API and
  PostgreSQL database); closes together with Phase 2.
- **Phase 4 — Product Service:** CODE COMPLETE (catalog with search, and admin pages to
  manage it); its admin pages wait for the same Auth0 check.
- **Phase 5 — Cart Service:** CODE COMPLETE (a cart for signed-in customers); waits for the
  same Auth0 check.
- **Phase 6 — Order Service:** CODE COMPLETE (checkout with **fake** payments, order history,
  order administration); waits for the same Auth0 check.
- **Phase 7 — Inventory Service:** CODE COMPLETE (stock, held for orders while they are paid);
  waits for the same Auth0 check.
- **Phase 8 — Payments:** the checkout shows Razorpay as a PREVIEW; nothing is connected.
- **Phase 9 — Events:** CODE COMPLETE (customers get messages about their orders, through an
  outbox and RabbitMQ); waits for the same Auth0 check.
- **Phase 10 — API gateway:** CODE COMPLETE (one public address for the API, with limits; the
  services behind it stay private); waits for the same Auth0 check.
- **Phase 11 — Docker:** COMPLETE (an image for every part, and the whole shop with one command).
- Everything beyond Phase 11 is PLANNED / NOT YET IMPLEMENTED.

See `docs/ROADMAP.md` for the full phase plan and `docs/LEARNING/` for per-phase
learning records.

## What exists today

- `apps/web/` — Next.js (App Router) + React + TypeScript storefront. Accessible
  application shell, a catalog with search, filters and sorting, product pages, a cart,
  checkout, an account area, and admin pages for products, categories and orders.
  Sign-in through Auth0 is optional: without settings the storefront runs without it.
- `services/user/` — the User Service: Fastify, PostgreSQL, an OpenAPI contract. The
  storefront works without it and then has no saved profile or addresses.
- `services/product/` — the Product Service, on the same stack. Without it the storefront
  runs, but has no products to show.
- `services/cart/` — the Cart Service. It asks the Product Service for current prices.
- `services/order/` — the Order Service: checkout and orders. The checkout shows
  Razorpay as a preview; it isn't connected, and no money is taken.
- `services/inventory/` — the Inventory Service: how many there are, and what is promised to
  orders.
- `services/notification/` — the Notification Service: messages about orders, in the account
  area. It sends no email.
- `services/gateway/` — the API gateway: the one public address in front of all services.
- `packages/service-kit/` — what the services share: token check, error format, settings,
  database connection, events and test tools.
- `infrastructure/` — the whole shop in containers, or only PostgreSQL and RabbitMQ for
  development; and the tests of the images.
- `docs/` — product, architecture, API, data, roadmap, learning, and decision records.

## See the shop

With Docker, from this directory:

```bash
docker compose -f infrastructure/local/shop.yaml up -d --build --wait
docker compose -f infrastructure/local/shop.yaml run --rm sample    # a few products
```

Then open <http://localhost:3000>. More in `infrastructure/README.md`. An Auth0 account is needed
only for sign-in, and what comes after it: cart, orders and admin pages.

To work on the code, start the Product Service (`services/product/README.md`), the gateway
(`services/gateway/README.md`) and the web app (`apps/web/README.md`) without containers.

## Target architecture (planned, phased)

These are the intended technologies, introduced only when a phase demonstrates the
need (see `docs/ARCHITECTURE.md` and `docs/DECISIONS/`):

- Next.js frontend (Phase 1 — in place)
- Auth0 authentication (Phase 2 — in place)
- Evolutionary coarse-grained services (Phase 3+; User, Product, Cart, Order, Inventory and
  Notification Service in place)
- PostgreSQL per-service datastores (Phase 3 — in place)
- Redis only when a measured need exists
- Event-driven communication (Phase 9 — in place, `docs/EVENTS.md`)
- API gateway (Phase 10 — in place)
- Docker (Phase 11 — in place)
- CI/CD and cloud deployment (later phases)

## Repository layout

```
apps/web/           Next.js storefront (Phase 1)
services/user/      User Service (Phase 3)
services/product/   Product Service (Phase 4)
services/cart/      Cart Service (Phase 5)
services/order/     Order Service (Phase 6)
services/inventory/ Inventory Service (Phase 7)
services/notification/ Notification Service (Phase 9)
services/gateway/   API gateway (Phase 10)
packages/           code the services share
infrastructure/     the shop in containers (Phase 11); infra-as-code later
docs/               product, architecture, API, data, roadmap, learning, ADRs
```

## How to contribute / operate

Work follows a strict per-sub-phase workflow (understand → design → implement →
test → document → review → checkpoint). The operating contract for any session —
human or AI — is `docs/KIRO_WORKFLOW.md`. The repository documentation is the
source of truth.
