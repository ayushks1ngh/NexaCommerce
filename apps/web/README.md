# NexaCommerce Web (`apps/web`)

The NexaCommerce storefront frontend: a Next.js (App Router) + React + TypeScript
application with a product catalog, sign-in through Auth0, an account page and an
admin area for the catalog. Products come from the Product Service (`services/product`),
saved profiles and addresses from the User Service (`services/user`), the cart from the
Cart Service (`services/cart`), orders from the Order Service (`services/order`),
stock from the Inventory Service (`services/inventory`), messages about orders from the
Notification Service (`services/notification`). It reaches them all
through the gateway (`services/gateway`). Pages that need something that isn't running say so.

See `../../docs/ROADMAP.md` for phase sequencing and `../../docs/LEARNING/PHASE-1.md`
to `PHASE-11.md` for the learning records.

## Requirements

- **Node.js 22.12 or newer 22.x**, as in CI and for the User Service.
- **npm 10.x**.

> This package includes an `.npmrc` with `legacy-peer-deps=true`. It works around a
> known npm 10.8.2 dependency-resolver crash while installing the test tooling's
> optional peer graph. A plain `npm install` picks it up automatically.

## Setup

From this directory (`apps/web`):

```bash
npm install
```

That is enough to run the storefront without sign-in. To see products, start
`../../services/product` and `../../services/gateway`, and copy `.env.example` to `.env.local`. To turn sign-in on, follow
`../../docs/AUTH0_SETUP.md`.

To run it in a container, with everything it needs: `../../infrastructure/README.md`.

## Scripts

| Script | Command | Purpose |
|---|---|---|
| Dev server | `npm run dev` | Start the local development server (http://localhost:3000). |
| Production build | `npm run build` | Type-check, lint-time compile, and produce the optimized build. |
| Start (prod) | `npm run start` | Serve the production build (run `npm run build` first). |
| Lint | `npm run lint` | ESLint (includes `jsx-a11y` accessibility rules). |
| Type-check | `npx tsc --noEmit` | Strict TypeScript check. |
| Test | `npm test` | Run the Vitest unit/component/accessibility suite once. |
| End-to-end | `npm run test:e2e` | Runs the production build with a local identity provider and the real services. First run `npm run build` here, `npm ci && npm run build` in the repository root, and start the database and the broker: `docker compose -f ../../infrastructure/local/compose.yaml up -d --wait`. Needs `openssl`. |
| Test (watch) | `npm run test:watch` | Run Vitest in watch mode. |

## Routes

- `/` — landing page.
- `/products` — catalog with search, category, price range, sorting and paging, all in the address.
- `/products/[slug]` — product detail.
- `/account` — needs sign-in. With the User Service: display name and addresses.
- `/account/addresses/new`, `/account/addresses/[addressId]` — add, change or delete an address.
- `/account/messages` — what happened to the customer's orders. Needs the Notification Service.
- `/cart` — needs sign-in and the Cart Service. Products are added on their own page.
- `/checkout`, `/orders`, `/orders/[orderId]` — need sign-in and the Order Service. Payments are fake.
- `/admin/products/[productId]` — also shows and changes the stock, with the permissions
  `inventory:read` and `inventory:write`.
- `/admin/orders` — needs the admin role, and the permissions `orders:read` and `orders:write`.
- `/admin`, `/admin/products`, `/admin/categories` — manage the catalog. Needs the `admin` role; others get a 403. Saving also
  needs permissions in the access token.
- `/auth/login`, `/auth/callback`, `/auth/logout` — handled by the Auth0 SDK in `src/proxy.ts`.
- Unknown routes and products show a not-found page. For products, browsers get it with status
  200 and a `noindex` tag, because the page is streamed (ADR-007).

## Project layout

```
e2e/                                # end-to-end tests: sign-in, account, catalog, cart, orders, stock
src/
  proxy.ts                          # auth routes, and access checks before rendering
  app/
    layout.tsx                      # root layout: accessible shell (skip link, header/nav, main, footer)
    page.tsx                        # landing page
    error.tsx                       # route error boundary (client component)
    not-found.tsx                   # custom 404 UI
    _components/                    # shared UI primitives (Container, Card, Button, NavLink)
    products/
      page.tsx                      # catalog
      _components/                  # card, picture, search form
      [slug]/page.tsx               # product detail
    account/, cart/, checkout/, orders/, admin/                # protected pages
    forbidden.tsx                   # custom 403 UI
    sign-in-error/                  # failed or unavailable sign-in
  lib/
    auth/                           # settings, user and roles, access rules, session
    cart/                           # Cart Service client (server only), quantity rules
    orders/                         # Order Service client (server only), names of statuses
    stock/                          # Inventory Service client (server only), reasons
    services/                       # where the API is, and how it is called
    users/                          # User Service client (server only), address form
    format.ts                       # money formatter
    products/
      catalog.ts                    # what customers see, kept for a minute
      admin.ts                      # what staff see and change, never cached
      search.ts, product-form.ts    # address bar and form values
  types/                            # local type augmentations
```

## Notes

- Money is stored as `{ amount: string, currency: string }` (decimal string, never a
  float) per `../../docs/API.md`; it is parsed only at the display boundary.
- After staff change something, this server drops its cached catalog at once. Other servers
  follow within a minute.
