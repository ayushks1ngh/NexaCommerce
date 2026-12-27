import { closed, Id, line, orNull, Time } from "@nexacommerce/service-kit";
import { Type, type Static } from "typebox";
import { REASONS } from "./db/schema.js";

const uuid = "[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
export const Ids = Type.Object(
  { ids: Type.String({ pattern: `^${uuid}(,${uuid}){0,99}$`, description: "Up to 100 product IDs, separated by commas" }) },
  closed,
);

export const Availability = Type.Object({
  items: Type.Array(
    Type.Object({
      productId: Id,
      availability: Type.Enum(["in_stock", "low", "out_of_stock"]),
      left: Type.Union([Type.Integer(), Type.Null()], { description: "How many, when there are only a few" }),
    }),
  ),
});

const level = { productId: Id, onHand: Type.Integer(), reserved: Type.Integer(), available: Type.Integer() };
export const Levels = Type.Object({ items: Type.Array(Type.Object(level)) });
export const Stock = Type.Object({
  ...level,
  movements: Type.Array(
    Type.Object({
      id: Id,
      change: Type.Integer(),
      onHand: Type.Integer({ description: "Afterwards" }),
      reason: Type.Enum([...REASONS, "sold"]),
      note: orNull(Type.String()),
      actor: orNull(Type.String()),
      orderId: Type.Union([Id, Type.Null()]),
      at: Time,
    }),
    { description: "The latest 20" },
  ),
});
export const ProductId = Type.Object({ productId: Id });
export const Adjustment = Type.Object(
  {
    change: Type.Union([Type.Integer({ minimum: 1, maximum: 100_000 }), Type.Integer({ minimum: -100_000, maximum: -1 })], {
      description: "How many more, or fewer when negative",
    }),
    reason: Type.Enum([...REASONS]),
    note: Type.Optional(line(200)),
  },
  closed,
);
export type Adjustment = Static<typeof Adjustment>;
export const RequestKey = Type.Object({
  "idempotency-key": Type.String({ format: "uuid", description: "Made by the client, one per change. Repeating a request with it is safe" }),
});

export const ReservationId = Type.Object({ reservationId: Id });
export const Wanted = Type.Object(
  {
    items: Type.Array(Type.Object({ productId: Id, quantity: Type.Integer({ minimum: 1, maximum: 1000 }) }, closed), { minItems: 1, maxItems: 50 }),
  },
  closed,
);
export const Done = Type.Object({ status: Type.Enum(["held", "committed", "released"]) });
export const Overdue = Type.Object({ heldForSeconds: Type.Integer({ minimum: 1, maximum: 86_400 }) }, closed);
export const ReservationIds = Type.Object({ ids: Type.Array(Id) });
