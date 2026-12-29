// Messages as the Notification Service describes them (services/notification/openapi.json).

export type Kind = "order_confirmed" | "order_payment_failed" | "order_shipped" | "order_delivered";
export type Notification = {
  id: string;
  kind: Kind;
  orderId: string;
  /** For people, e.g. NX-7KQ2M9XWPA. */
  orderReference: string;
  /** When it happened. */
  at: string;
  read: boolean;
};
