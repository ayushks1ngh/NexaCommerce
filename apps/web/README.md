# NexaCommerce Web (`apps/web`)

The NexaCommerce storefront frontend: a Next.js (App Router) + React + TypeScript
application with a product catalog, sign-in through Auth0, an account page and an
admin area. Product data still comes from typed in-repo fixtures; there is **no
backend or database** yet.

See `../../docs/ROADMAP.md` for phase sequencing and `../../docs/LEARNING/PHASE-1.md`
and `PHASE-2.md` for the learning records.

## Requirements

- **Node.js 20.9 or newer 20.x** (developed against v20.20.0). Do not use a newer major without
  revalidating; some test tooling is pinned for Node 20 compatibility.
- **npm 10.x** (developed against 10.8.2).

> This package includes an `.npmrc` with `legacy-peer-deps=true`. It works around a
> known npm 10.8.2 dependency-resolver crash while installing the test tooling's
> optional peer graph. A plain `npm install` picks it up automatically.

## Setup

From this directory (`apps/web`):

```bash
npm install
```

That is enough to run the storefront without sign-in. To turn sign-in on, follow
`../../docs/AUTH0_SETUP.md`.

## Scripts

| Script | Command | Purpose |
|---|---|---|
| Dev server | `npm run dev` | Start the local development server (http://localhost:3000). |
| Production build | `npm run build` | Type-check, lint-time compile, and produce the optimized build. |
| Start (prod) | `npm run start` | Serve the production build (run `npm run build` first). |
| Lint | `npm run lint` | ESLint (includes `jsx-a11y` accessibility rules). |
| Type-check | `npx tsc --noEmit` | Strict TypeScript check. |
| Test | `npm test` | Run the Vitest unit/component/accessibility suite once. |
| End-to-end | `npm run test:e2e` | Signs in to the production build through a local identity provider (run `npm run build` first; needs `openssl`). |
| Test (watch) | `npm run test:watch` | Run Vitest in watch mode. |

## Routes

- `/` — landing page.
- `/products` — catalog grid (from fixtures), with loading and empty states.
- `/products/[slug]` — product detail (statically generated for known fixture slugs).
- `/account` — needs sign-in.
- `/admin` — needs the `admin` role; others get a 403.
- `/auth/login`, `/auth/callback`, `/auth/logout` — handled by the Auth0 SDK in `src/proxy.ts`.
- Unknown routes/slugs render a custom not-found page.

## Project layout

```
e2e/                                # end-to-end sign-in tests
src/
  proxy.ts                          # auth routes, and access checks before rendering
  app/
    layout.tsx                      # root layout: accessible shell (skip link, header/nav, main, footer)
    page.tsx                        # landing page
    error.tsx                       # route error boundary (client component)
    not-found.tsx                   # custom 404 UI
    _components/                    # shared UI primitives (Container, Card, Button, NavLink)
    products/
      page.tsx                      # catalog grid
      loading.tsx                   # catalog loading UI
      _components/product-card.tsx  # catalog card
      [slug]/page.tsx               # product detail
    account/, admin/                # protected pages
    forbidden.tsx                   # custom 403 UI
    sign-in-error/                  # failed or unavailable sign-in
  lib/
    auth/                           # settings, user and roles, access rules, session
    format.ts                       # money formatter
    products/
      types.ts                      # Product/Category/Money types
      fixtures.ts                   # in-repo typed fixture data (removed when the Product Service exists)
  types/                            # local type augmentations
```

## Notes

- Money is stored as `{ amount: string, currency: string }` (decimal string, never a
  float) per `../../docs/API.md`; it is parsed only at the display boundary.
- Fixtures are static typed data, **not** a mock server or API, and are intended to be
  removed once the Product Service is implemented (roadmap Phase 4).
