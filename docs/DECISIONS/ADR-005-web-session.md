# ADR-005: Encrypted cookie session, with tokens kept on the server

- **Status:** ACCEPTED; implemented in `apps/web/src/lib/auth` and `apps/web/src/proxy.ts`
- **Date:** 2026-12-25

## Context

ADR-002 chose Auth0 and left the session design to Phase 2. The storefront is
server-rendered by Next.js, has no backend service yet, and must not expose
tokens to browser code.

## Options considered

1. **Encrypted cookie session** managed by the Auth0 Next.js SDK.
2. **Server-side session store** (PostgreSQL or Redis) with an opaque cookie.
3. **Tokens in the browser** (single-page application style).

## Decision

Use the Auth0 SDK (`@auth0/nextjs-auth0` v4) with an encrypted, `HttpOnly`,
`SameSite=Lax` cookie: 24 hours of inactivity, 7 days at most. The cookie holds
only the claims the app uses (`sub`, name, email, verified flag, roles).

Changed from the SDK's defaults:

- The endpoint that gives access tokens to browser code is off.
- The ID token isn't sent in the logout URL, where history and logs would keep it.
- Failed sign-ins show our own page; only an error code is logged.

Access is checked twice. `proxy.ts` gives refusals a real 307 or 403, because
Next has already sent status 200 by the time a page runs. Each page then checks
again (`requireUser`, `requireRole`), because a path pattern is easy to get
wrong. Hiding a link is never the control.

## Threats

| Threat | Answer |
|---|---|
| Stolen or injected authorization code | PKCE, `state` and `nonce`, checked by the SDK |
| Script reading the session or tokens | `HttpOnly`; no token endpoint; React escapes names |
| Cross-site requests | `SameSite=Lax`. Future changes to data must use Server Actions or POST, never GET |
| Being signed out by another site | Possible, since sign-out is a link. Accepted as a nuisance only |
| Redirect to another site after sign-in | `returnTo` is limited to this site |
| Forged Host header | `APP_BASE_URL` is required, not inferred |
| Edited cookie | Authenticated encryption; treated as signed out |
| Invented role names | Only roles the app knows count |

## Consequences

- No session database to run, and sessions work across several web servers.
- **A session can't be ended from the server** before it expires, and a removed
  role shows the admin pages until the next sign-in, 7 days at most. Reading or
  changing anything there needs permissions in the access token, which the
  services check. Those end within the token's lifetime, an hour or less.

## Reviewed in Phase 4

Admin pages now change data. The decision stays: the web session only decides which
pages are shown, the access token decides what is allowed.

## Revisit when

"Sign out everywhere" is needed, an hour is too long for a removed permission, or
the cookie outgrows browser limits. Option 2 is the next step.
