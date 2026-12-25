# Phase 2 Learning Record — Auth0 Authentication

- **Phase status:** CODE COMPLETE. Closing it needs one sign-in with a real Auth0
  tenant (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-25
- **Related:** ADR-002, ADR-005, `docs/ROADMAP.md` Phase 2

## Concepts

- **Authentication vs authorization** — Auth0 says who someone is. NexaCommerce
  decides what they may do.
- **OAuth 2.0 and OpenID Connect** — OAuth hands out access to APIs. OIDC adds
  the ID token, which says who signed in.
- **Authorization Code + PKCE** — the browser carries only a one-time code. The
  server swaps it for tokens and proves it started the sign-in.
- **`state` and `nonce`** — `state` ties the callback to this browser; `nonce`
  ties the ID token to this attempt.
- **`sub`** — the identifier that never changes. Email can.

## The flow in this repository

1. A visitor opens `/account`. `src/proxy.ts` finds no session and redirects to
   `/auth/login?returnTo=/account`.
2. The SDK stores `state`, `nonce` and the PKCE verifier in a short-lived cookie
   and redirects to Auth0.
3. Auth0 returns to `/auth/callback` with a code. The server exchanges it, checks
   the ID token and writes the encrypted session cookie.
4. The visitor lands on `/account`, which checks the session itself
   (`requireUser` in `src/lib/auth/session.ts`).

## Important files

| File | Role |
|---|---|
| `src/lib/auth/config.ts` | Are the settings complete? |
| `src/lib/auth/auth0.ts` | SDK setup |
| `src/lib/auth/user.ts` | Claims to `User`, roles |
| `src/lib/auth/access.ts`, `src/proxy.ts` | Path rules, with the right HTTP status |
| `src/lib/auth/session.ts` | `getUser`, `requireUser`, `requireRole` |
| `e2e/` | Signs in through a local identity provider |

## Things that went wrong, and why

- **Refusals came back as 200.** With Cache Components, Next sends the page's
  static shell before a page can check anything. The check had to happen earlier,
  in the proxy.
- **A build without Auth0 settings had "signed out" baked in.** Nothing on the
  page depended on the request, so Next prerendered it. `connection()` marks the
  decision as one to make per request.
- **Sign-in links must be `<a>`, not `<Link>`.** Next prefetches links it can see,
  and prefetching a logout link signs people out.

## Questions to be able to answer

1. Why does the callback need both `state` and `nonce`?
2. What could someone do with a stolen authorization code, and what stops them?
3. Why is the page checked again after the proxy has checked it?
4. Why link customer records to `sub` rather than to email?
5. An admin loses the role. When does the app notice, and why?
