# Phase 3 Learning Record — User Service

- **Phase status:** CODE COMPLETE. Closing it needs a check with a real Auth0 tenant
  (`docs/AUTH0_SETUP.md`), together with Phase 2.
- **Last reviewed:** 2026-12-25
- **Related:** ADR-006, `services/user/README.md`, `docs/ROADMAP.md` Phase 3

## Concepts

- **ID token vs access token** — the ID token tells the web app who signed in. The
  access token tells an API what the caller may do. An API must refuse ID tokens;
  the audience is how it tells them apart.
- **JWKS** — Auth0 publishes its public keys. The service downloads them once and can
  then check tokens without asking Auth0 each time.
- **Refresh token rotation** — every use gives a new one and ends the old one.
- **Idempotent creation** — two first visits at once must give one profile. A unique
  constraint decides, not an "is it there?" check.
- **Constraint, lock or check in code?** — a constraint holds whatever the code does.
  Rules across rows need a lock. A check in code alone loses races.
- **Least privilege** — the running service can't drop its own tables.
- **Contract** — `openapi.json` is generated and tested, so it can't drift.

## A request, step by step

1. The proxy renews the access token if it is about to expire.
2. The page asks the service, with the token and a request ID.
3. The service checks the token before it reads the content.
4. It looks up the person by `sub`, or creates them, and stops if suspended.
5. The query names that person's ID, so nobody else's data can come back.
6. The response schema drops every field it doesn't list.

## Things that went wrong, and why

- **A page renewed the token and lost it.** Proxy and page both renewed tokens with
  less than 30 seconds left. A token could cross that line in between; the page then
  used up the refresh token without being able to store the new one.
- **Fastify removes unknown fields by default.** A typing mistake would look saved.
  It now answers 422.
- **Database errors quote the data.** Logging the message would have put addresses in
  the logs.
- **The algorithm check wasn't tested.** Removing it broke no test, because the test
  key named its own algorithm.

## Questions to be able to answer

1. Why must the service refuse an ID token, although Auth0 signed it?
2. What happens to customers if a 401 is sent while Auth0 is down?
3. Why is somebody else's address a 404 and not a 403?
4. Two requests each make a different address the default. What stops both from winning?
5. Why does the service not use the account that runs the migrations?

## Not built on purpose

Admin pages for users (the API exists; the admin area comes with Phase 4), deleting
an account (needs the retention decision, `docs/DATABASE.md` section 10), rate limits
(Phase 10), container images (Phase 11).
