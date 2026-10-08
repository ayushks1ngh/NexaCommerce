# NexaCommerce Web (`apps/web`)

The NexaCommerce storefront frontend: a Next.js (App Router) + React + TypeScript
application. This is the Phase 1 foundation — an accessible storefront shell and a
**fixture-driven** product catalog/detail experience. There is **no backend,
authentication, database, or network data access** in this phase; product data
comes from typed in-repo fixtures.

See `../../docs/ROADMAP.md` for phase sequencing and `../../docs/LEARNING/PHASE-1.md`
for the detailed Phase 1 learning record.

## Requirements

- **Node.js 20.x** (developed against v20.20.0). Do not use a newer major without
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

## Scripts

| Script | Command | Purpose |
|---|---|---|
| Dev server | `npm run dev` | Start the local development server (http://localhost:3000). |
| Production build | `npm run build` | Type-check, lint-time compile, and produce the optimized build. |
| Start (prod) | `npm run start` | Serve the production build (run `npm run build` first). |
| Lint | `npm run lint` | ESLint (includes `jsx-a11y` accessibility rules). |
| Type-check | `npx tsc --noEmit` | Strict TypeScript check. |
| Test | `npm test` | Run the Vitest unit/component/accessibility suite once. |
| Test (watch) | `npm run test:watch` | Run Vitest in watch mode. |

## Routes (Phase 1)

- `/` — landing page.
- `/products` — catalog grid (from fixtures), with loading and empty states.
- `/products/[slug]` — product detail (statically generated for known fixture slugs).
- Unknown routes/slugs render a custom not-found page.

## Project layout

```
src/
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
  lib/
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
