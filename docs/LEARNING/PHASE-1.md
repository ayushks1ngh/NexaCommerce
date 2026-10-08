# Phase 1 Learning Record — Next.js Frontend Foundation

- **Phase status:** COMPLETE — sub-phases 1A–1J implemented and verified locally
- **Implementation status:** The accessible Next.js storefront foundation (shell, routing, server/
  client boundary, design tokens/primitives, typed fixtures, catalog, detail, UI states, tests) is
  built and verified. No backend, auth, or data stores (correct for Phase 1).
- **Last reviewed:** 2026-10-08
- **Related curriculum:** `docs/LEARNING.md`; roadmap entry: `docs/ROADMAP.md` Phase 1

> This document is a record of Phase 1. Each sub-phase was implemented after a teach-before-code
> explanation, verified (type-check, lint, test, build), and committed as its own focused
> checkpoint, following `docs/KIRO_WORKFLOW.md`. Each sub-phase below carries an implementation
> record describing what actually exists in the repository.

---

## 1. Phase objective (from `docs/ROADMAP.md` Phase 1)

Build a small, accessible web shell and a public catalog experience **using fixture data only** —
with **no backend and no authentication**. The deliverable is a locally runnable, responsive
storefront shell that demonstrates React/Next.js fundamentals, TypeScript boundaries, deliberate
rendering choices, an accessibility baseline, and visible empty/loading/error states.

What Phase 1 is **not**: it is not Auth0, not a backend, not a database, not a real catalog service,
and not a fake backend pretending to be one. Fixtures are typed in-repo data, not a mock server.

---

## 2. Why Phase 1 comes first

Per the architecture's sequencing (`docs/ARCHITECTURE.md` §3.2), the first runnable increment is a
Next.js + TypeScript frontend, before Auth0 and before any backend capability. This lets the
developer learn the browser/server model, component/state model, routing, and accessibility on
safe, data-free ground before security and distributed-systems complexity arrive.

---

## 3. Prerequisite concepts to understand before implementation

These are explained in depth (teach-before-code) at the start of **Sub-phase 1A**:

- **Next.js** — a React framework that adds routing, server/client rendering, and build tooling.
- **Why Next.js** — it is the planned customer/admin frontend and a possible future thin BFF
  boundary; it supports deliberate server vs client rendering by data sensitivity.
- **React** — a library for building UI from composable components with props and state.
- **TypeScript** — JavaScript with static types; catches a class of errors at compile time and
  models UI/API states explicitly. Used because it is the shared language across web and services.
- **package.json** — the project manifest: metadata, scripts, and declared dependencies.
- **package-lock.json** — the exact, resolved dependency tree for reproducible installs.
- **npm** — the Node package manager used to install dependencies and run scripts.
- **dependencies vs devDependencies** — runtime needs vs build/test/lint-time-only needs.
- **Next.js App Router** — the file-system router based on the `app/` directory with layouts,
  nested routes, and server/client component boundaries.
- **ESLint** — a static analysis tool that enforces code quality and catches likely bugs.
- **What a production build validates** — that the app type-checks, lints (per config), compiles,
  and produces an optimized, servable output without runtime-only surprises.

The developer should be able to explain each of these before 1A implementation begins.

---

## 4. Sub-phase plan (1A–1J)

Each sub-phase is implemented **one at a time**, with teach-before-code, explicit approval, tests,
documentation, and a stop. Ordering may be refined via a documented decision, but future-phase
concerns (auth, backend, data stores) must not leak in.

### 1A — Frontend Project Foundation

- **What we will learn:** How a Next.js + TypeScript project is structured and configured; what
  each config/manifest file does; strict TypeScript; linting; and what a production build verifies.
- **Why it matters:** A correct, strict, lint-clean foundation prevents a whole category of defects
  and makes every later sub-phase safer and more legible.
- **NexaCommerce connection:** This is the root of the customer/admin frontend named throughout
  `docs/ARCHITECTURE.md` §4.1.
- **Expected implementation:** Initialize `apps/web` with Next.js (App Router), React, TypeScript
  (strict), Tailwind, ESLint, using npm; add basic project configuration; verify dev server and a
  production build run.
- **Explicitly out of scope:** Auth0, authentication/authorization, any backend, API, database,
  PostgreSQL, Redis, broker, gateway, BFF, Docker, Kubernetes, AWS, CI/CD, product catalog, cart,
  orders, payments, inventory, a fake backend, and any unnecessary dependency.

#### 1A — Implementation record (IMPLEMENTED, verified locally; not yet committed as of writing)

**Environment (baseline, not upgraded):** Node.js v20.20.0, npm 10.8.2. Phase 1 targets Node 20.x.

**How it was created:** scaffolded with `create-next-app` from inside `apps/`:

```
npx create-next-app@latest web --typescript --tailwind --eslint --app \
  --src-dir --import-alias "@/*" --use-npm --no-turbopack
```

**Installed versions (approved via Option A — kept current majors, no downgrade):**

| Package | Version |
|---|---|
| next | 16.4.0 |
| react / react-dom | 19.3.0 |
| typescript | 5.9.3 |
| eslint | 9.39.5 |
| eslint-config-next | 16.4.0 |
| tailwindcss | 4.3.3 |
| @types/node | ^20 (matches Node baseline) |

**Important files (17 tracked under `apps/web/`):**

- `package.json` — scripts (`dev`, `build`, `start`, `lint`); runtime deps (next, react, react-dom)
  vs devDeps (types, eslint, typescript, tailwind).
- `package-lock.json` — exact resolved tree; committed for reproducible installs.
- `tsconfig.json` — **strict mode on** (`"strict": true`); `@/*` → `./src/*`; `moduleResolution: bundler`; `noEmit`.
- `next.config.ts`, `eslint.config.mjs` — framework and lint configuration.
- `src/app/` — App Router entry: `layout.tsx` (root layout), `page.tsx` (home), `globals.css`.
- `public/*.svg`, `src/app/favicon.ico` — default static assets.
- `apps/web/.gitignore` — trimmed to frontend-specific rules only (see .gitignore policy below).
- `AGENTS.md` — generated by the scaffold (not authored by us); retained as-is.

**Commands learned:**

- `npx create-next-app@latest ...` — scaffold a Next.js app non-interactively via flags.
- `npm run dev` / `npm run build` / `npm run start` / `npm run lint` — project scripts.
- `npx tsc --noEmit` — type-check without emitting files.
- `git check-ignore -q <path>` — verify whether a path is ignored.
- `git add -An <path>` — dry-run to list exactly what would be tracked (ignored files excluded).

**Validation performed (all passed):**

| Check | Command | Result |
|---|---|---|
| Type-check | `npx tsc --noEmit` | PASS |
| Lint | `npm run lint` | PASS (exit 0, no errors/warnings) |
| Production build | `npm run build` | PASS (compiled; TS validated; routes `/` and `/_not-found` prerendered static) |

Verified via `git check-ignore` that `node_modules/`, `.next/`, `.env`, `.env.local`, and
`next-env.d.ts` are ignored, while `package-lock.json` and `.env.example` are tracked.

**.gitignore policy (decision):** NexaCommerce uses a **root-level `/.gitignore`** for
repository-wide rules (`node_modules/`, `.next/`, `dist/`, `build/`, `.env`, `.env.*`,
`!.env.example`, `coverage/`, `logs/`, `*.log`) because the monorepo will hold multiple
apps/services. The scaffold-generated `apps/web/.gitignore` was trimmed to **frontend-specific
rules only** (yarn/pnp artifacts, `/out/`, `.DS_Store`, `*.pem`, `.vercel`, `*.tsbuildinfo`,
`next-env.d.ts`) to avoid duplication. The scaffold's original `.env*` line was removed because it
would have overridden the root `!.env.example` exception inside `apps/web`.

**Corrections recorded (honesty):**

- In Next.js 16, `next build` uses **Turbopack by default**. The `--no-turbopack` flag only
  affected the dev-server scaffold choice, which is also why `@tailwindcss/turbopack` is present as
  a devDependency. Earlier framing that implied webpack-only was imprecise.
- `AGENTS.md` was generated by the scaffold, not authored as part of our work.

**Known issue (accepted, documented — Option A):** `npm audit` reports 5 high-severity advisories,
all from a single transitive chain used only by lint tooling:
`eslint-config-next → @next/eslint-plugin-next → fast-glob → micromatch → braces`. `braces` has a
stack-exhaustion DoS advisory. This is a **devDependency only** (not in the production runtime
bundle) and the realistic attack vector (malicious glob patterns fed to the local linter) does not
apply to linting our own code. `npm audit fix --force` was **not** run because it would downgrade
`eslint-config-next` to 14.x — a breaking mismatch against `next@16`. To be revisited when a
patched transitive tree is available. Dependency/secret scanning as a CI gate remains a Phase 13
roadmap item.

**Questions the developer should be able to answer after 1A:**

- What does each of `package.json`, `package-lock.json`, `tsconfig.json`, `next.config.ts`, and
  `eslint.config.mjs` do?
- Why commit `package-lock.json` but ignore `node_modules/`?
- What is the difference between dependencies and devDependencies, with an example of each here?
- What does strict TypeScript buy us, and what can it *not* validate (runtime/untrusted input)?
- What does a production build (`next build`) actually verify beyond `next dev`?
- Why a root-level `.gitignore` for this repo, and why was the scaffold's `.env*` line removed?

**Common mistakes avoided:**

- Did not let `node_modules/` become committable (root ignore created *before* install).
- Did not force an incompatible dependency downgrade to clear a dev-only advisory.
- Did not add any dependency beyond the approved scaffold set.
- Did not pull any future-phase concern (auth/backend/data/Docker/CI) into 1A.

**Checkpoint status for 1A:** Implemented and verified locally. **Not yet committed** at the time
of writing this record; the Phase 1A git checkpoint is a separate, human-approved step.

- **What we will learn:** App Router routing, nested layouts, and a shared application shell
  (header/nav/main/footer) using semantic HTML.
- **Why it matters:** Routing and layout structure are the skeleton every page hangs on; semantic
  structure is the foundation of accessibility.
- **NexaCommerce connection:** The shell hosts customer and (later) minimal admin routes in one web
  app, per `docs/ARCHITECTURE.md` §4.1.
- **Expected implementation:** Define route/layout structure and a basic accessible shell with
  placeholder routes.
- **Explicitly out of scope:** Real data, auth-gated routes, admin authorization, and any backend
  calls.

#### 1B — Implementation record (IMPLEMENTED, verified locally; not yet committed as of writing)

**What was built:** a semantic, accessible application shell and the storefront routing skeleton,
using fixture-free structural placeholders only.

**Files changed (5, all approved):**

| File | Change |
|---|---|
| `src/app/layout.tsx` | Rewrote root layout: skip link → `<header>` with brand + `<nav aria-label="Primary">` → `<main id="main-content">` wrapping `children` → `<footer>`; real `metadata` with a title template (`%s · NexaCommerce`). |
| `src/app/page.tsx` | Replaced the demo/marketing page with a minimal semantic landing section (`<h1>` + intro). |
| `src/app/globals.css` | Fixed `body` font-family to use `var(--font-sans)` (the configured Geist variable) instead of the scaffold's hard-coded Arial, which had overridden it. |
| `src/app/products/page.tsx` | New placeholder catalog route (`/products`) with its own metadata. |
| `src/app/products/[productId]/page.tsx` | New placeholder dynamic detail route (`/products/[productId]`), static (does not consume `params` yet — see decision below). |

**Validation performed (all passed):**

| Check | Command | Result |
|---|---|---|
| Production build | `npm run build` | PASS — routes `/`, `/_not-found`, `/products`, `/products/[productId]` compile |
| Type-check | `npx tsc --noEmit` | PASS (after build regenerates route types) |
| Lint | `npm run lint` | PASS (exit 0; includes `jsx-a11y`) |

**Manual keyboard/accessibility verification (via rendered production HTML):**

- Skip link is the **first focusable element** (DOM order: skip-link → header → nav → main),
  `sr-only` until focused, `href="#main-content"` matching `<main id="main-content">`.
- Landmarks present: `<header>`, `<nav aria-label="Primary">`, `<main>`, `<footer>`, single `<h1>`.
- Nav uses `next/link`, rendering real keyboard-operable `<a>` elements (`/` and `/products`).
- `/products` served with title `Products · NexaCommerce` (metadata template works);
  `/products/sku-123` returned HTTP 200 (dynamic route works).

**Important decisions and corrections (honesty):**

- **Next 16 "Cache Components" + dynamic `params`:** the first version of the detail route did
  `const { productId } = await params`. The production build failed because, with Cache Components
  enabled, accessing request-time data (`params`) during static prerendering requires an explicit
  strategy (`<Suspense>`, `"use cache"`, or a blocking route). Those are **data-fetching concerns
  that belong to 1G/1H**, not to a structural routing sub-phase. Decision: keep the 1B detail route
  **static** and not consume `params` yet. The `[productId]` segment still establishes the URL
  shape; reading the id and its data is deferred.
- **Standalone `tsc` vs build-generated route types:** Next generates `PageProps`/`LayoutProps`
  route types during `next build`/`next dev`. A standalone `tsc --noEmit` run on a brand-new route
  can report missing route types until a build regenerates them; running the build first resolves
  this. (This is why the verification order is build → type-check.)
- **globals.css font fix** was explicitly approved as a scaffold-inconsistency fix, not design-system
  work. No tokens or UI primitives were introduced.

**Commands learned:**

- `npm run start` + `curl` to inspect rendered production HTML for accessibility structure.
- Reading `next build` route output: `○` (static) vs `◐` (partial prerender) markers.

**Questions the developer should be able to answer after 1B:**

- How does the App Router map folders/`page.tsx`/`layout.tsx` to URLs and shared UI?
- What does the root layout own (`<html>`/`<body>`) and why does it persist across navigation?
- What are HTML landmarks and why does a single `<main>` + skip link matter for keyboard/AT users?
- Why use `next/link` instead of a plain `<a>` for internal navigation?
- Why did consuming `params` break the static build under Cache Components, and why is deferring it
  the right 1B choice?

**Common mistakes avoided:**

- Did not build design tokens, UI primitives, fixtures, catalog/detail logic, states, or tests.
- Did not force a dynamic-data workaround into a structural sub-phase.
- Did not add a custom `not-found.tsx` (deferred to 1H per decision); relied on Next's default.

**Checkpoint status for 1B:** Implemented and verified locally. **Not yet committed** at the time
of writing; the Phase 1B git checkpoint is a separate, human-approved step.

- **What we will learn:** The distinction between server and client components, when each is
  appropriate, and how rendering/caching choices follow from data sensitivity and interactivity.
- **Why it matters:** Choosing the wrong boundary leaks secrets, harms performance, or breaks
  interactivity. `docs/ARCHITECTURE.md` §4.1 requires keeping browser concerns separate from
  server-only concerns.
- **NexaCommerce connection:** Public catalog can use server rendering/caching; personalized data
  (later: cart/profile/checkout/admin) must not leak through shared caches.
- **Expected implementation:** Demonstrate deliberate server vs client component choices on the
  shell/catalog pages.
- **Explicitly out of scope:** Secrets, tokens, protected APIs, and personalized data (no auth yet).

#### 1C — Implementation record (IMPLEMENTED, verified locally)

**What was built:** the server/client boundary demonstrated via a single small client island —
active-aware navigation links — while the entire application shell stays server-rendered.

**Files changed (2):**

| File | Change |
|---|---|
| `src/app/_components/nav-link.tsx` | New `"use client"` component. Uses `usePathname()` to mark the active link with `aria-current="page"` and active styling. The `_components` folder is a Next **private folder** (underscore prefix) so it is never treated as a route. |
| `src/app/layout.tsx` | Nav links now use `NavLink`; the links are wrapped in `<Suspense>` with a non-active fallback. Layout, header, main, footer remain **server components**. The brand link still uses plain `next/link` (not active-aware). |

**Validation (all passed):** `npm run build` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS.
Rendered-HTML check: on `/`, the Home link carries `aria-current="page"` + active style and Products
does not; on `/products`, exactly one link is current. Shell confirmed server-rendered; only the
nav links are client code.

**Key decision / correction (honesty — Next 16 Cache Components):** the first version marked
`NavLink` `"use client"` and used `usePathname()` directly in the layout. The build failed with
`CLIENT_HOOK_DYNAMIC`: under Cache Components, a client hook that reads request-time routing data
must sit inside a `<Suspense>` boundary so the surrounding shell can still be statically
prerendered. Fix (per Next guidance): wrap the nav island in `<Suspense>` with a static fallback
that renders the links without active styling; the active state hydrates on the client. This is the
same family of behavior seen in 1B with `params` — Next 16 forces request-time/dynamic reads to be
explicitly bounded.

**Concepts demonstrated:** server-by-default; `"use client"` marks a boundary whose code ships to
the browser; push the client boundary to the smallest leaf ("client island inside a server shell");
a client component may receive server content as children but cannot import a server component;
`aria-current` as an accessibility signal.

**Questions the developer should be able to answer:** Why is server the default and what are its
security/performance benefits? What exactly does `"use client"` change? Why extract only the nav
links instead of making the layout a client component? Why did `usePathname` require `<Suspense>`
under Cache Components?

**Out of scope held:** no design tokens/primitives, no fixtures/catalog/detail, no states, no tests,
no data fetching, no auth/backend. No new dependencies.

**Checkpoint status for 1C:** Implemented and verified locally; committed as its own checkpoint.



- **What we will learn:** Design tokens, consistent styling with Tailwind, and a WCAG 2.2 AA
  accessibility baseline (semantic structure, keyboard operability, visible focus, contrast, labels).
- **Why it matters:** `docs/PRD.md` §10.4 targets WCAG 2.2 AA for customer and admin experiences;
  accessibility and design consistency are cheaper to build in than to retrofit.
- **NexaCommerce connection:** Shared design primitives organized by product feature, not by
  mirroring microservice internals (`docs/ARCHITECTURE.md` §4.1).
- **Expected implementation:** Establish design tokens and a small set of accessible, reusable UI
  primitives.
- **Explicitly out of scope:** A heavyweight component library beyond need, theming systems, or any
  backend-driven styling.

#### 1D — Implementation record (IMPLEMENTED, verified locally)

**What was built:** a small set of design tokens and three accessible, reusable UI primitives — not
a full design system.

**Files changed (4 new + 2 modified):**

| File | Change |
|---|---|
| `src/app/globals.css` | Added tokens via Tailwind 4 `@theme`: `surface`, `border`, `muted`, `primary`, `primary-foreground`, `ring` — each with light and dark (`prefers-color-scheme`) values. |
| `src/app/_components/container.tsx` | New layout primitive (centers + caps width); replaces the repeated `mx-auto max-w-5xl px-4` pattern. Server component. |
| `src/app/_components/card.tsx` | New raised-surface primitive using `surface`/`border` tokens (for the catalog in 1F). Server component. |
| `src/app/_components/button.tsx` | New accessible action primitive: real `<button>`, `focus-visible` ring using the `ring` token (WCAG 2.4.7), disabled state not conveyed by color alone, `primary`/`secondary` variants. Server component. |
| `src/app/layout.tsx` | Refactored shell to use `Container`; borders/muted text now use tokens (`border-border`, `text-muted`). |

**Validation (all passed):** `npm run build` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS.

**Decisions / scope discipline:** Kept the token set intentionally small — every token maps to a
real need already in the shell/catalog (background, foreground, surface, border, muted text, primary
action, focus ring). `Button` and `Card` are exported library primitives consumed starting in 1F;
they are not dead code. No theming/dark-mode toggle system was built (automatic
`prefers-color-scheme` only). No component library dependency added.

**Accessibility choices:** focus-visible ring with offset for clear keyboard focus; disabled styling
combines opacity + cursor + native `disabled` semantics (not color alone); primitives render real
semantic elements.

**Questions the developer should be able to answer:** What is a design token and why centralize
them? How do Tailwind 4 `@theme` tokens become utility classes (`bg-surface`, `text-muted`)? Why is
`focus-visible` preferred over `focus` for keyboard rings? Why keep the primitive set small?

**Out of scope held:** no fixtures/catalog/detail logic, no states, no tests, no auth/backend/data.

**Checkpoint status for 1D:** Implemented and verified locally; committed as its own checkpoint.


### 1E — Typed Product Fixture Model

- **What we will learn:** Modeling domain data with TypeScript types and representing a product with
  fixtures, honoring the conceptual Product entity in `docs/DATABASE.md`.
- **Why it matters:** Typed fixtures let the UI be built and tested with no backend, while keeping
  the shape honest to the planned contract.
- **NexaCommerce connection:** Mirrors the Product/Category entity outlines (SKU, name, slug, price
  amount/currency, publication status, media references) without implementing the Product Service.
- **Expected implementation:** Define product/category TypeScript types and in-repo fixture data;
  represent money as `{ amount, currency }` (no floating point) per `docs/API.md` §2.1.
- **Explicitly out of scope:** Any database, API call, Product Service, or persistence. Fixtures are
  static in-repo data, not a mock server.

#### 1E — Implementation record (IMPLEMENTED, verified locally)

**What was built:** typed domain model and in-repo fixtures for products/categories, plus a money
display helper. No backend, API, database, or mock server.

**Files changed (3 new):**

| File | Change |
|---|---|
| `src/lib/products/types.ts` | `Money` (`amount: string`, `currency: string` — decimal string, never float, per docs/API.md §2.1), `Category`, `Availability`, `Product` (id, sku, name, slug, description, price, categoryId, availability) — mirroring docs/DATABASE.md conceptual entities. |
| `src/lib/products/fixtures.ts` | Static typed sample data (4 products, 3 categories) + synchronous accessors `getAllProducts`, `getProductBySlug`, `getCategoryById`. Plain data lookups — no promises/network/caching. |
| `src/lib/format.ts` | `formatMoney(money, locale)` — parses the string amount only at the presentation boundary and formats via `Intl.NumberFormat`, keeping the stored value float-free. |

**Validation (all passed):** `npm run build` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS.

**Decisions:** domain model placed under `src/lib/` (not `app/`) because it is not routing. Money
amount kept as a string end-to-end; conversion to a number happens only inside `formatMoney` for
display. Availability is an explicit display-only indication, not authoritative stock (that is the
future Inventory Service's responsibility). Fixtures and helpers are consumed starting in 1F.

**Questions the developer should be able to answer:** Why represent money as a string, not a float?
Why do fixtures live in the repo as typed data rather than behind a mock API? Why is availability
display-only here? Where will these fixtures be removed, and why (roadmap Phase 4)?

**Out of scope held:** no catalog/detail UI yet, no states, no tests, no auth/backend/data stores.

**Checkpoint status for 1E:** Implemented and verified locally; committed as its own checkpoint.


### 1F — Product Catalog

- **What we will learn:** Rendering a list/grid from typed fixtures; basic client-side
  filter/sort patterns; responsive layout.
- **Why it matters:** The catalog is the entry of the customer journey (`docs/PRD.md` §7.1).
- **NexaCommerce connection:** Implements the discover step of discover → cart → checkout → track,
  using fixtures as a stand-in for the future Product Service reads.
- **Expected implementation:** A responsive, accessible catalog page driven by fixtures.
- **Explicitly out of scope:** Server-side search, pagination against a real API, cart actions, and
  any network calls.

#### 1F — Implementation record (IMPLEMENTED, verified locally)

**What was built:** a responsive, accessible catalog grid rendered from the 1E fixtures using the 1D
primitives.

**Files changed (1 new + 1 modified):**

| File | Change |
|---|---|
| `src/app/products/_components/product-card.tsx` | New presentational server component. Renders name (linking to `/products/[slug]`), category, truncated description, formatted price (`formatMoney`), and a text availability indicator. |
| `src/app/products/page.tsx` | Renders `getAllProducts()` as a responsive grid (`grid-cols-1 → sm:2 → lg:3`) of `ProductCard`s inside a `role="list"`. |

**Validation (all passed):** `npm run build` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS.
Rendered-HTML check: all 4 fixture products appear with formatted prices (`$12.00`–`$49.00`),
availability as text, and slug-based detail links (`/products/classic-cotton-t-shirt`, etc.).

**Accessibility choices:** grid is a semantic list (`<ul role="list">` / `<li>`); each card is an
`<article>` with an `<h3>` title; availability is conveyed with text, not color alone (WCAG 1.4.1);
title link has a visible focus-visible ring.

**Decision / honest note:** catalog cards link to `/products/{slug}` while the dynamic route segment
is currently named `[productId]`. The slug is used as the opaque route identifier for now; the
placeholder detail page does not yet read it. Final param naming/semantics are settled in 1G.

**Out of scope held:** no real search/pagination/API, no cart actions, no network calls, no tests.

**Checkpoint status for 1F:** Implemented and verified locally; committed as its own checkpoint.


### 1G — Product Detail

- **What we will learn:** Dynamic routes and detail pages; presenting price, description, media
  references, and an availability indication from fixtures.
- **Why it matters:** Product detail is where evaluation happens before purchase (`docs/PRD.md`
  FR-C05).
- **NexaCommerce connection:** The detail view a future Product Service `GET /v1/products/{id}` will
  back; for now it reads a fixture.
- **Expected implementation:** A dynamic product-detail route rendering a single fixture product.
- **Explicitly out of scope:** Add-to-cart behavior, reviews, real availability from Inventory, and
  any backend call.

#### 1G — Implementation record (IMPLEMENTED, verified locally)

**What was built:** a product detail page on a dynamic route, driven by fixtures, with per-product
metadata and not-found handling for unknown slugs.

**Files changed:** renamed the dynamic segment from `[productId]` to `[slug]` (the fixtures' natural
key, matching the catalog links) and replaced the placeholder with a real detail page.

| File | Change |
|---|---|
| `src/app/products/[productId]/` | Removed (replaced by `[slug]`). |
| `src/app/products/[slug]/page.tsx` | New. `generateStaticParams` pre-generates a static page per known slug; `generateMetadata` sets per-product title/description; the page reads `await params`, looks up the fixture, calls `notFound()` for unknown slugs, and renders category, name, SKU, description, formatted price, availability text, and a **disabled** "Add to cart (coming soon)" Button. |

**Validation (all passed):** `npm run build` PASS (known slugs prerendered static:
`/products/classic-cotton-t-shirt`, etc.), `npx tsc --noEmit` PASS, `npm run lint` PASS.
Rendered-HTML check: known product shows correct title/price/SKU and disabled button; out-of-stock
product shows "Out of stock".

**Key decision (Cache Components, resolved the right way):** consuming `params` first failed to
prerender (same `blocking-prerender-dynamic` family seen in 1B/1C). Because the fixture set is
finite and known at build time, the correct fix was `generateStaticParams` — turning each known
product page into a fully static page — rather than `instant = false` or a Suspense wrapper. This is
also how a real published-catalog detail page should behave.

**Known item deferred to 1H (honest):** for an **unknown** slug, the correct not-found **UI** is
shown, but the HTTP status is **200**, not 404. This is a documented characteristic of Partial
Prerendering: the static shell is streamed (committing a 200 status line) before the dynamic
`notFound()` runs and streams its UI. Proper 404 UX/status and a custom `not-found.tsx` belong to
**1H** (UI states / resilience), so this refinement is intentionally deferred, not patched into 1G.

**Out of scope held:** no add-to-cart logic (button is disabled/non-functional), no reviews, no real
inventory, no backend, no tests.

**Checkpoint status for 1G:** Implemented and verified locally; committed as its own checkpoint.


### 1H — UI States / Resilience

- **What we will learn:** Explicit empty, loading, and error states, and how to make them visible
  and accessible.
- **Why it matters:** The Phase 1 Definition of Done requires visible empty/loading/error states;
  resilient UI states are a core React/Next.js skill (`docs/ROADMAP.md` Phase 1).
- **NexaCommerce connection:** Establishes the state-handling pattern reused across cart, checkout,
  and admin later.
- **Expected implementation:** Loading and error boundaries and empty-state handling for catalog and
  detail, driven by fixture scenarios.
- **Explicitly out of scope:** Real network error handling, retries/backoff against a backend, and
  auth error flows.

#### 1H — Implementation record (IMPLEMENTED, verified locally)

**What was built:** explicit loading, error, empty, and not-found states for the shell/catalog,
including the custom 404 deferred from 1G.

**Files changed (3 new + 1 modified):**

| File | Change |
|---|---|
| `src/app/not-found.tsx` | Global custom 404 UI (replaces Next's default). Rendered on `notFound()` and unmatched routes; links back home via the `Button` primitive. Resolves the 1G deferral. |
| `src/app/products/loading.tsx` | Catalog loading UI (App Router `loading.tsx`): `role="status"` announced message + `aria-hidden` skeleton grid. |
| `src/app/error.tsx` | Client-component route error boundary (`"use client"`), receives `error` + `reset`; shows a recoverable `role="alert"` message and a "Try again" button; does not leak the raw error to users; logs digest/message as a telemetry placeholder. |
| `src/app/products/page.tsx` | Added an explicit empty state (friendly message when there are zero products) alongside the populated grid. |

**Validation (all passed):** `npm run build` PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS.
Rendered-HTML check: unknown slug and unknown route both render the custom "Page not found" UI;
known product still 200.

**Accessibility choices:** loading status announced via `role="status"`; skeletons `aria-hidden`;
error heading uses `role="alert"`; all states keyboard-navigable with token-based focus rings.

**Note on the 1G 404-status item:** the custom not-found **UI** is now in place. The HTTP **status**
for an unknown product slug remains 200 under Partial Prerendering (the static shell commits the
status before the dynamic `notFound()` streams). This is an accepted PPR characteristic; forcing a
hard 404 status would require opting the detail route out of PPR, which is a deliberate
performance/behavior tradeoff recorded here rather than silently applied.

**Out of scope held:** no real network error handling, no retries/backoff against a backend, no auth
error flows, no tests (tests are 1I).

**Checkpoint status for 1H:** Implemented and verified locally; committed as its own checkpoint.


### 1I — Testing / Accessibility Validation

- **What we will learn:** Component tests for key states, route smoke tests, type/lint checks, and
  keyboard + automated accessibility checks.
- **Why it matters:** Testing begins with the first feature (`docs/LEARNING.md`); the DoD requires
  critical UI to be keyboard usable and key states tested.
- **NexaCommerce connection:** Starts the risk-focused testing discipline carried through every
  phase.
- **Expected implementation:** A test setup (framework chosen with approval) plus tests for catalog,
  detail, and UI states, with at least one normal, one empty/invalid, and one error case; automated
  a11y checks plus manual keyboard verification.
- **Explicitly out of scope:** Backend/integration tests, contract tests, E2E against services, and
  load/security suites (later phases).

#### 1I — Implementation record (IMPLEMENTED, verified locally)

**What was built:** a test setup and a focused suite covering key behaviors and automated
accessibility checks.

**Test stack chosen (decision):** Vitest + React Testing Library + jest-dom + jsdom, with
`jest-axe` for automated a11y assertions. Rationale: Vitest is the standard, fast runner for the
Vite/Next + TS ecosystem; RTL encourages accessibility-oriented queries (by role/name); `jest-axe`
adds `toHaveNoViolations`. Chosen over `vitest-axe` (very low adoption) in favor of the
well-established `jest-axe`.

**Dependencies added (devDependencies, pinned exact):** `vitest@5.0.3`, `vite@8.3.4`,
`@vitejs/plugin-react@6.1.2`, `@testing-library/react@16.3.3`, `@testing-library/dom@10.4.2`,
`@testing-library/jest-dom@7.0.1`, `jsdom@26.1.0`, `jest-axe@11.0.0`, `@types/jest-axe@3.5.9`,
`axe-core@4.14.0`.

**Files changed:** `vitest.config.ts`, `vitest.setup.ts`, `.npmrc` (new); `package.json`
(`test`/`test:watch` scripts); `src/types/vitest-axe.d.ts` (matcher type augmentation); and 4 test
files — `src/lib/format.test.ts`, `src/lib/products/fixtures.test.ts`,
`src/app/not-found.test.tsx`, `src/app/products/_components/product-card.test.tsx`.

**Coverage (13 tests, all passing):** money formatter (normal + whole-number + locale);
fixtures (all/by-slug normal + unknown-slug negative + category + a referential-integrity
invariant); `ProductCard` (renders name/price/link, out-of-stock text, axe a11y); custom
`NotFound` (heading + home link, axe a11y). Each UI area includes at least one normal case and the
`ProductCard`/fixtures include a negative/edge case, matching the project's testing discipline.

**Validation (all passed):** `npm test` 13/13 PASS, `npx tsc --noEmit` PASS, `npm run lint` PASS,
`npm run build` PASS.

**Problems diagnosed and resolved (honesty — this sub-phase hit several real toolchain issues):**

1. **npm 10.8.2 `edgesOut` crash.** `npm install` of the test stack crashed in Arborist's
   peer-dependency resolver (`Cannot read properties of null (reading 'edgesOut')`), a known npm
   bug triggered by the optional peer graph (`vitest → jsdom → canvas`). Fix: install with
   `--legacy-peer-deps`, and add `apps/web/.npmrc` (`legacy-peer-deps=true`) so a fresh
   `npm install`/`npm ci` is reproducible on Node 20.x. The failed install did not mutate the
   manifest (verified before retrying).
2. **Missing `vite` peer.** `--legacy-peer-deps` skipped auto-installing `vite`, so Vitest failed
   with `Cannot find package 'vite'`. Fix: add `vite@8.3.4` explicitly (within Vitest 5's accepted
   `^8` range; also required by `@vitejs/plugin-react@6`).
3. **`jsdom@30` + Node 20 undici mismatch.** `webidl.util.markAsUncloneable is not a function` —
   jsdom 27+ bundles an undici that targets newer Node. Fix: pin `jsdom@26.1.0` (engines
   `>=18`), compatible with the Node 20.x baseline. (Consistent with "do not upgrade Node".)
4. **`toHaveNoViolations` not typed under Vitest.** jest-axe ships Jest types. Fix: add
   `src/types/vitest-axe.d.ts` augmenting Vitest's `Assertion` (declared matcher members directly
   to satisfy `@typescript-eslint/no-empty-object-type`).

**Known benign warning:** axe tests emit a React `act(...)` warning from `next/link`'s async state
update after render; tests still pass. Not addressed further in 1I.

**Pre-existing advisory unchanged:** the 5 high-severity `braces`/eslint-config-next dev-only
advisories from 1A remain (not newly introduced by the test stack); still not force-fixed.

**Out of scope held:** no backend/integration/contract/E2E tests, no load/security suites.

**Checkpoint status for 1I:** Implemented and verified locally; committed as its own checkpoint.


### 1J — Documentation / Git Checkpoint

- **What we will learn:** Writing fresh-clone run instructions and preparing a reviewed commit.
- **Why it matters:** The DoD requires fresh-clone instructions to work and decisions to be
  documented; checkpoints are reviewed, never automatic (`docs/KIRO_WORKFLOW.md` §17).
- **NexaCommerce connection:** Produces the `feat(web): establish accessible Next.js storefront
  foundation` checkpoint candidate and updates this learning record from plan to completion status.
- **Expected implementation:** Update README/run docs; update this `PHASE-1.md` to reflect what was
  actually built; propose the commit and wait for approval.
- **Explicitly out of scope:** Pushing without approval, and bundling any Phase 2 work.

#### 1J — Implementation record (IMPLEMENTED, verified locally)

**What was built:** accurate fresh-clone run documentation and finalization of this learning record.

**Files changed:** `apps/web/README.md` (replaced the scaffold default with real project docs:
requirements — Node 20.x / npm 10.x, the `.npmrc` note, setup, scripts table, routes, project
layout, and money/fixtures notes); this `PHASE-1.md` (all sub-phase records plus status flipped to
COMPLETE).

**Full Definition-of-Done verification (fresh gate, all PASS):** `npx tsc --noEmit` PASS,
`npm run lint` PASS, `npm test` 13/13 PASS, `npm run build` PASS.

**DoD checklist (from `docs/ROADMAP.md` Phase 1):**

- Fresh-clone instructions work — documented in `apps/web/README.md`; `npm install` → scripts
  verified. ✔
- Empty/loading/error states visible — catalog empty state, `loading.tsx`, `error.tsx`, custom
  `not-found.tsx` (1H). ✔
- No secrets or Auth0 placeholders presented as real — none present; no auth in Phase 1. ✔
- Critical UI keyboard usable — skip link, semantic landmarks, focus-visible rings, nav verified. ✔
- Decisions documented — token stack, test stack, Cache Components handling, dependency pins, and
  the `.npmrc` workaround all recorded. ✔

**Known/accepted items carried forward (not blockers):** (a) unknown product slug returns HTTP 200
with the correct not-found UI under Partial Prerendering; (b) `act(...)` warning from `next/link` in
axe tests; (c) the pre-existing dev-only `braces`/eslint-config-next advisories; (d) `.npmrc`
`legacy-peer-deps` workaround for the npm 10.8.2 bug.

**Note on the checkpoint commit name:** the roadmap suggests `feat(web): establish accessible
Next.js storefront foundation` as a single Phase 1 checkpoint. This implementation instead used one
focused commit per sub-phase (1A–1J) for a clearer, bisectable history, at the human's direction.

**Checkpoint status for 1J:** Implemented and verified locally; committed as its own checkpoint.

---

## 5. Phase 1 Definition of Done (from `docs/ROADMAP.md`)

- Fresh-clone instructions work.
- Empty/loading/error states are visible.
- No secrets or Auth0 placeholders presented as real.
- Critical UI is keyboard usable.
- Decisions are documented.
- Git checkpoint: `feat(web): establish accessible Next.js storefront foundation`.

---

## 6. Deferred / to-be-decided during Phase 1

- Node.js LTS version to target.
- Styling specifics beyond Tailwind baseline, and the test framework/runner choice (decided with
  approval, recorded here or via ADR if it shapes architecture).

---

## 7. Things explicitly NOT in Phase 1

Auth0, authentication/authorization, any backend or API, PostgreSQL/Redis/broker/gateway/BFF,
Docker/Kubernetes/cloud, CI/CD, cart/orders/payments/inventory logic, a fake backend, and any
dependency not required by the approved sub-phase.

---

## 8. Checkpoint status

**COMPLETE (local).** All sub-phases 1A–1J are implemented and verified locally — type-check, lint,
the Vitest suite (13 tests), and the production build all pass; accessibility (skip link, landmarks,
keyboard nav, axe checks) verified. Each sub-phase was committed as its own focused checkpoint
(1A→1J). Phase 1 delivers the fixture-driven accessible storefront foundation with no backend, auth,
or data stores, per the roadmap. Remaining steps are the human's review and the decision to push;
Phase 2 (Auth0) has not been started.
