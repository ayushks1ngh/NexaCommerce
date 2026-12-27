import { closed, Id, line, Time } from "@nexacommerce/service-kit";
import { Type, type Static } from "typebox";
import { STATUSES } from "./db/schema.js";
import { TEST_METHODS } from "./payments.js";

const orNull = <T extends Parameters<typeof Type.Union>[0][number]>(schema: T) => Type.Union([schema, Type.Null()]);
const Amount = Type.String({ pattern: "^(0|[1-9][0-9]{0,11})\\.[0-9]{2}$" });
const Money = Type.Object({ amount: Amount, currency: Type.String() });
const Status = Type.Enum([...STATUSES]);

const Item = Type.Object({
  productId: Id, sku: Type.String(), name: Type.String(), quantity: Type.Integer(), unitPrice: Money, lineTotal: Money,
});
const sums = { subtotal: Money, shipping: Money, total: Money };

export const Quote = Type.Object(
  {
    cartVersion: Type.Integer(),
    items: Type.Array(Type.Intersect([Item, Type.Object({ available: Type.Integer({ description: "How many can be bought now. Less than `quantity` means it can't be ordered" }) })])),
    ...sums,
  },
  { description: "What ordering the cart costs now" },
);
export const NewOrder = Type.Object(
  {
    cartVersion: Type.Integer({ minimum: 1, description: "From the quote" }),
    total: Type.Object({ amount: Amount, currency: Type.Enum(["USD"]) }, {
      ...closed, description: "The total the customer agreed to. If it is a different one by now, nothing is ordered",
    }),
    addressId: Id,
    paymentMethod: Type.Enum([...TEST_METHODS], { description: "A fake payment. No money moves" }),
  },
  closed,
);
export type NewOrder = Static<typeof NewOrder>;
export const RequestKey = Type.Object({
  "idempotency-key": Type.String({ format: "uuid", description: "Made by the client, one per order. Repeating a request with it is safe" }),
});

const summary = { id: Id, reference: Type.String(), status: Status, total: Money, createdAt: Time };
export const OrderSummary = Type.Object({ ...summary, itemCount: Type.Integer() });
const page = Type.Object({ nextCursor: orNull(Id), hasMore: Type.Boolean() });
export const OrderPage = Type.Object({ items: Type.Array(OrderSummary), page });
const Address = Type.Object({
  recipientName: Type.String(), line1: Type.String(), line2: orNull(Type.String()), city: Type.String(),
  region: orNull(Type.String()), postalCode: orNull(Type.String()), countryCode: Type.String(),
});
const detail = { ...summary, ...sums, items: Type.Array(Item), address: Address, paymentMethod: Type.String() };
export const Order = Type.Object({ ...detail, timeline: Type.Array(Type.Object({ status: Status, at: Time })) });
export const AdminOrder = Type.Object({
  ...detail,
  customerId: Id,
  version: Type.Integer(),
  timeline: Type.Array(Type.Object({ status: Status, at: Time, actor: orNull(Type.String()) })),
  nextStatuses: Type.Array(Status, { description: "What staff can change it to" }),
});

const paging = { limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })), cursor: Type.Optional(Id) };
export const Paging = Type.Object(paging, closed);
export const AdminSearch = Type.Object(
  { reference: Type.Optional(line(20, "The whole reference")), status: Type.Optional(Status), ...paging },
  closed,
);
export type AdminSearch = Static<typeof AdminSearch>;
export const OrderId = Type.Object({ orderId: Id });
export const Transition = Type.Object({ status: Type.Enum(["shipped", "delivered"]) }, closed);
