import { closed, Id, Time } from "@nexacommerce/service-kit";
import { Type } from "typebox";
import { KINDS } from "./db/schema.js";

const Notification = Type.Object({
  id: Id, kind: Type.Enum([...KINDS]), orderId: Id, orderReference: Type.String(), at: Time, read: Type.Boolean(),
});
export const NotificationPage = Type.Object({
  items: Type.Array(Notification),
  unread: Type.Integer({ description: "Of all, not only of this page" }),
  page: Type.Object({ nextCursor: Type.Union([Id, Type.Null()]), hasMore: Type.Boolean() }),
});
export const Paging = Type.Object(
  { limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })), cursor: Type.Optional(Id) },
  closed,
);
export const Shown = Type.Object({ ids: Type.Array(Id, { minItems: 1, maxItems: 100, description: "The ones the customer has seen" }) }, closed);
