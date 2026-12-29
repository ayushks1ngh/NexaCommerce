# Events

What services tell each other after the fact. Decisions: [ADR-011](DECISIONS/ADR-011-events.md).
The definition that is checked: `packages/service-kit/src/events.ts`.

## List

| Type | Sent by | When | Received by |
|---|---|---|---|
| `order.confirmed.v1` | Order Service | The payment was approved | Notification Service |
| `order.payment_failed.v1` | Order Service | The payment was declined | Notification Service |
| `order.shipped.v1` | Order Service | Staff marked it as shipped | Notification Service |
| `order.delivered.v1` | Order Service | Staff marked it as delivered | Notification Service |

## Example

```json
{
  "specversion": "1.0",
  "id": "0b9c2c0e-7d0f-4c39-8f0b-3f1f6a1f5a55",
  "source": "/services/order",
  "type": "order.confirmed.v1",
  "subject": "7f3b1c52-93f6-8a10-8c2e-1a2b3c4d5e6f",
  "time": "2026-12-29T12:00:00.000Z",
  "requestid": "3f0c1a5e-2b7d-4f77-9a43-5d1f0c9b7e21",
  "data": {
    "orderId": "7f3b1c52-93f6-8a10-8c2e-1a2b3c4d5e6f",
    "orderVersion": 2,
    "reference": "NX-7KQ2M9XWPA",
    "customerId": "c1a4d6b8-1111-4222-8333-944455556666",
    "total": { "amount": "35.00", "currency": "USD" }
  }
}
```

`requestid` is the request that caused it; the Order Service's log has the same ID. It is
missing when a job was the cause.

## Rules

- **Facts, in the past tense.** Not instructions: the sender doesn't know who listens.
- **No personal data** beyond IDs and the order's reference. No names, addresses or email.
  Whoever needs them asks the service that owns them, which can still say no.
- **Expect repeats.** The same event keeps its `id`.
- **Expect the wrong sequence.** `orderVersion` tells which of two events about an order is newer.
- **Adding a field** is fine. Receivers ignore what they don't know.
- **Changing or removing one** is a new type, `….v2`. Send both until nobody receives `v1`.

## Add a receiver

1. In `infrastructure/local/broker.json`, for both places (`nexa` and `nexa_test`): a queue, one for
   what is put aside, their bindings, the retry policy, and a user that can only read them.
2. Receive with `consume` from `@nexacommerce/service-kit/messaging`. Make handling safe to repeat.
3. Look after what is put aside, as `services/notification` does.

The broker reads the file when it starts:
`docker compose -f infrastructure/local/compose.yaml restart rabbitmq`.
