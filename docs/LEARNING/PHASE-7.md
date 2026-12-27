# Phase 7 Learning Record — Inventory Service

- **Phase status:** CODE COMPLETE. The check with a real Auth0 tenant is open, as for
  Phases 2 to 6 (`docs/AUTH0_SETUP.md`).
- **Last reviewed:** 2026-12-27
- **Related:** ADR-010, `services/inventory/README.md`, `docs/ROADMAP.md` Phase 7

## Concepts

- **Race condition** — two requests both read "1 left", and both sell it. Reading and
  changing have to be one step.
- **Row lock** — `select … for update` makes the second request wait until the first is done.
- **Deadlock** — A waits for B while B waits for A. If everybody locks in the same sequence,
  that can't happen.
- **Reservation** — a promise with two ways to end: sold or given back.
- **Ledger** — a list of changes that is only added to. The current number is its sum.
- **Compensation** — undoing a step in another service with a new request, because there is no
  shared transaction to roll back.
- **Defence in depth** — the code checks for overselling, and a database constraint refuses it
  even if the code is wrong.

## Things that went wrong, and why

- **A check proved nothing.** To test the tests, safeguards were removed one at a time. All
  were "caught", because one new test left an error behind that failed every run. A test run
  must be clean before its failures mean anything.
- **One safeguard has no test that fails without it:** locking in sorted sequence. PostgreSQL
  happened to use the same sequence anyway. That isn't guaranteed, so the sorting stays.

- **Tests failed only when the computer was busy.** The database log showed why: saving one
  file to disk took 5.6 seconds, and a test may take 5. The test databases no longer wait
  for the disk. A longer time limit would only have hidden it.

## Questions to be able to answer

1. Why hold stock before the payment, and not take it afterwards?
2. Why does the Order Service decide what happens to held stock?
3. The Order Service crashes after holding stock. Who notices, and when?
4. Why is "sold" not a reason that staff can choose?
5. Why may the web app not have the service key?

## Not built on purpose

Several warehouses, partial deliveries, backorders, messages when something is back in stock,
filtering the catalog by availability.
