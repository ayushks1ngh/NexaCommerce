import { randomUUID } from "node:crypto";
import { Ajv } from "ajv";
import addFormatsModule from "ajv-formats";
import { Type, type Static } from "typebox";
import { Id, Time } from "./schemas.js";

// What services tell each other after the fact. The list, who sends what and how it
// may change: docs/EVENTS.md. The envelope is CloudEvents 1.0.

const OrderFacts = Type.Object({
  orderId: Id,
  /** Goes up by one with every step, so a receiver can tell which came later. */
  orderVersion: Type.Integer({ minimum: 1 }),
  reference: Type.String({ minLength: 1, maxLength: 40 }),
  /** The User Service's ID. No name, address or email: whoever needs them asks for them. */
  customerId: Id,
  total: Type.Object({ amount: Type.String({ pattern: "^[0-9]+\\.[0-9]{2}$" }), currency: Type.String({ pattern: "^[A-Z]{3}$" }) }),
});
export type OrderFacts = Static<typeof OrderFacts>;

/** The version is part of the name: a different meaning gets a new name. */
export const EVENT_TYPES = ["order.confirmed.v1", "order.payment_failed.v1", "order.shipped.v1", "order.delivered.v1"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const Event = Type.Object({
  specversion: Type.Literal("1.0"),
  /** Stays the same however often the event is delivered. */
  id: Id,
  source: Type.String({ minLength: 1 }),
  type: Type.Enum([...EVENT_TYPES]),
  subject: Id,
  time: Time,
  /** The request that caused it, to find it in the logs of both services. */
  requestid: Type.Optional(Type.String()),
  data: OrderFacts,
});
export type Event = Static<typeof Event>;

const ajv = new Ajv();
addFormatsModule.default(ajv);
const matches = ajv.compile(Event);
/** Whether it is what was agreed. Fields that aren't known are fine. */
export const isEvent = (value: unknown): value is Event => matches(value);

export const newEvent = (source: string, type: EventType, data: OrderFacts, requestId?: string | null): Event => ({
  specversion: "1.0", id: randomUUID(), source, type, subject: data.orderId, time: new Date().toISOString(),
  ...(requestId && { requestid: requestId }), data,
});
