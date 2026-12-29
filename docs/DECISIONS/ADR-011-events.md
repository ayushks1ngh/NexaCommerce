# ADR-011: Events, the outbox and RabbitMQ

- **Status:** ACCEPTED; implemented in `services/order`, `services/notification` and `packages/service-kit`
- **Date:** 2026-12-29

## Context

Customers want to know when something happens to their order. The Order Service shouldn't have
to wait for that, or fail with it. But a message that is lost silently is worse than none.

## Decision

| Question | Choice | Instead of | Because |
|---|---|---|---|
| Broker | RabbitMQ 4.4 with quorum queues | Kafka; a cloud queue; PostgreSQL as a queue | Retries, delays and dead letters are built in. We don't need to replay a long history. A cloud isn't chosen yet. PostgreSQL would do for one receiver, but every receiver would need access to the sender's database |
| Database and broker can't change together | An outbox: the event is a row, written in the same transaction as the change | Sending after saving | After a crash in between, the event would be lost |
| Sending from the outbox | Each copy of the Order Service looks twice a second; a lock lets one send at a time | Reading the database's log (CDC) | One query on a small index. Keeps the sequence |
| When is an event sent? | When a queue has stored it. One that no queue takes stays in the outbox | When it left the service | A mistake in the setup loses nothing |
| Repeated events | The event's ID is the message's primary key | "Exactly once" | No broker can promise that across two systems |
| Handling fails | Again after 2, 4, 6… seconds. After nine attempts it is put aside in `notification.orders.dead` | Trying for ever | One bad event would hold up the rest |
| The receiver's database is down | Handed back, which isn't counted | Counting it | Otherwise an outage would put good events aside |
| Who sets up queues | A file, `infrastructure/local/broker.json` | The services | They need no right to change queues. The Order Service can only write, the Notification Service only read |
| Envelope | CloudEvents 1.0, checked by sender and receiver | Our own | A standard, for free |

### What stays as it is

Ordering still asks the Inventory Service directly. The customer is waiting for the answer,
and a job already repairs what fails (ADR-010). An event would replace something that works
with something that is harder to follow.

### The first receiver

The Notification Service keeps messages, and the account page shows them. That is useful
without an email provider. Email can be added there, without the Order Service noticing.

Events name customers by the User Service's ID, not by the token's `sub` (ADR-006). So the
Notification Service asks the User Service who is calling.

## Consequences

- Messages come a moment later, usually within a second.
- Ordering doesn't need the broker. While it is away, events wait in the database.
- An event can arrive twice, or after a newer one. Every receiver has to cope with that.
- Without `BROKER_URL`, the outbox grows and nothing is sent. The log says so.
- One broker is a single point of failure for messages, though not for orders. Quorum queues
  survive the loss of a server only when there are three.
- The Notification Service needs the User Service to show messages, but not to receive them.
- Orders from before this change have no messages.
- Messages are kept without a limit for now. That belongs to the open question of how long to
  keep orders.

## Revisit when

A second kind of receiver needs old events, a cloud is chosen (Phase 14), or looking twice a
second is measurably too slow or too much work.
