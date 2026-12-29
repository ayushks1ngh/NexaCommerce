# Phase 9 Learning Record — Events

- **Phase status:** CODE COMPLETE. The check with a real Auth0 tenant is open, as for
  Phases 2 to 7 (`docs/AUTH0_SETUP.md`). Phase 8 (real payments) is still open and wasn't needed.
- **Last reviewed:** 2026-12-29
- **Related:** ADR-011, `docs/EVENTS.md`, `services/notification/README.md`

## Concepts

- **Dual write** — changing two systems that share no transaction. After a crash in between,
  one knows something the other doesn't.
- **Outbox** — writing the message into the same database first, and sending it from there.
- **At least once** — the sender repeats until it is sure. So the receiver must expect repeats.
- **Idempotent receiver** — here simply a primary key: the second time, the place is taken.
- **Acknowledgement** — the queue keeps an event until the receiver says it is done.
- **Dead letter** — an event that failed too often, put aside so that the others can pass.
  Without somebody who looks at it, that is only a slower way to lose it.
- **Eventual consistency** — the order is confirmed now, the message says so a moment later.

## Things that went wrong, and why

- **One order could hold up all others.** The job that settles open payments stopped at the
  first order it couldn't save. That was possible before, but saving had never failed. Since
  each step also writes an event, it could. Now it notes the order and goes on.
- **A new table, and every order failed.** `serial` columns use a sequence, which needs a
  permission of its own, and the service's account has few on purpose. An identity column doesn't.
- **A test failed two times out of six.** It noted the starting point after sending the event,
  sometimes too late. The code was right. Repeating a new test several times is worth it when
  it is about timing.
- **A test passed without the thing it was for.** Stopping "waits for work in progress", but the
  test let the work finish at the same moment. It was found by taking the waiting out.

## Questions to be able to answer

1. The Order Service crashes right after the broker has stored an event. What happens?
2. Why isn't it enough to send the event right after saving the order?
3. Why does a database outage not count as a failed attempt?
4. "Shipped" arrives before "confirmed". What does the customer see?
5. Why does the event have no email address in it?
6. Why is stock still booked with a request and not with an event?

## Not built on purpose

Email, SMS, preferences, other receivers, events from other services, replaying history,
traces with OpenTelemetry (Phase 15; until then, the request ID is in the event).
