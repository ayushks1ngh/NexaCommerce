# NexaCommerce

A learning-focused, production-oriented e-commerce platform, built incrementally
so each capability teaches the engineering concept behind it. "Production-oriented"
describes design intent and engineering discipline — **not** a claim that the system
is production-ready.

## Current status

- **Phase 0 — Product & architecture foundation:** COMPLETE (documentation only).
- **Phase 1 — Next.js frontend foundation:** COMPLETE (accessible, fixture-driven
  storefront shell; no backend, auth, or data stores).
- **Phase 2 — Auth0 authentication:** CODE COMPLETE (sign-in, account page, admin role);
  closes after one sign-in with a real Auth0 tenant. See `docs/AUTH0_SETUP.md`.
- **Phase 3 — User Service:** CODE COMPLETE (profiles and addresses, with its own API and
  PostgreSQL database); closes together with Phase 2.
- Everything beyond Phase 3 is PLANNED / NOT YET IMPLEMENTED.

See `docs/ROADMAP.md` for the full phase plan and `docs/LEARNING/` for per-phase
learning records.

## What exists today

- `apps/web/` — Next.js (App Router) + React + TypeScript storefront. Accessible
  application shell, a fixture-driven product catalog and detail pages, loading/
  error/empty/not-found states, and a Vitest + Testing Library + axe test suite.
  Sign-in through Auth0 is optional: without settings the storefront runs without it.
  Product data comes from typed **in-repo fixtures** until Phase 4.
- `services/user/` — the User Service: Fastify, PostgreSQL, an OpenAPI contract. The
  storefront works without it and then has no saved profile or addresses.
- `infrastructure/local/` — PostgreSQL for development and tests.
- `docs/` — product, architecture, API, data, roadmap, learning, and decision records.

See `apps/web/README.md` and `services/user/README.md` for how to run them.

## Target architecture (planned, phased)

These are the intended technologies, introduced only when a phase demonstrates the
need (see `docs/ARCHITECTURE.md` and `docs/DECISIONS/`):

- Next.js frontend (Phase 1 — in place)
- Auth0 authentication (Phase 2 — in place)
- Evolutionary coarse-grained services (Phase 3+; User Service in place)
- PostgreSQL per-service datastores (Phase 3 — in place)
- Redis only when a measured need exists
- Event-driven communication (introduced in Phase 9)
- Docker, CI/CD, and cloud deployment (later phases)

## Repository layout

```
apps/web/           Next.js storefront (Phase 1)
services/user/      User Service (Phase 3)
infrastructure/     local PostgreSQL; infra-as-code later
docs/               product, architecture, API, data, roadmap, learning, ADRs
```

## How to contribute / operate

Work follows a strict per-sub-phase workflow (understand → design → implement →
test → document → review → checkpoint). The operating contract for any session —
human or AI — is `docs/KIRO_WORKFLOW.md`. The repository documentation is the
source of truth.
