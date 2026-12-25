import { closed, Id, Time } from "@nexacommerce/service-kit";
import { Type } from "typebox";

export const MAX_QUANTITY = 20;
export const MAX_ITEMS = 50;

const Money = Type.Object({ amount: Type.String(), currency: Type.String() });
const orNothing = <T extends Parameters<typeof Type.Union>[0][number]>(schema: T) => Type.Union([schema, Type.Null()]);

const Item = Type.Object({
  productId: Id,
  name: Type.String(),
  slug: orNothing(Type.String({ description: "Null when the product isn't for sale, or can't be looked up" })),
  image: orNothing(Type.Object({ url: Type.String(), alt: Type.String() })),
  quantity: Type.Integer(),
  available: Type.Boolean({ description: "False when it is no longer for sale. It then doesn't count in the total" }),
  unitPrice: Money,
  lineTotal: Money,
  previousPrice: orNothing(Type.Object({ amount: Type.String(), currency: Type.String() }, {
    description: "The price when it was put in the cart, if that was a different one",
  })),
  addedAt: Time,
});
export const Cart = Type.Object({
  id: orNothing(Id),
  version: Type.Integer({ description: "0 for a cart that was never used" }),
  items: Type.Array(Item, { description: "The last added first" }),
  estimatedTotal: Money,
  current: Type.Boolean({
    description: "False when the Product Service couldn't be asked. Names and prices are then those from when the products were added",
  }),
});
export const Quantity = Type.Object({ quantity: Type.Integer({ minimum: 1, maximum: MAX_QUANTITY }) }, closed);
export const ProductId = Type.Object({ productId: Id });
