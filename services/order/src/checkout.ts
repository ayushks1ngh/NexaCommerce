import { createHash, randomInt } from "node:crypto";
import { compare, Problem, sum, times } from "@nexacommerce/service-kit";
import { and, eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { events, items, orders, type Order } from "./db/schema.js";
import type { Asker, Neighbours } from "./neighbours.js";
import type { Payments } from "./payments.js";
import type { NewOrder } from "./schemas.js";
import { recordPayment } from "./orders.js";
import { shippingFor } from "./shipping.js";

export type Checkout = { db: Db; neighbours: Neighbours; payments: Payments };
type Log = { warn(details: object, message: string): void };

/** What the cart costs now, from the services that decide it. */
export async function quote({ neighbours }: Checkout, asker: Asker) {
  const cart = await neighbours.cart(asker);
  if (!cart.id || cart.items.length === 0) throw new Problem(409, "CART_EMPTY", "The cart is empty.");
  const products = await neighbours.products(cart.items.map((i) => i.productId), asker.requestId);
  const lines = cart.items.map(({ productId, quantity }) => {
    const product = products.get(productId);
    if (!product) throw new Problem(409, "PRODUCT_UNAVAILABLE", "Something in the cart is no longer for sale.");
    if (product.price.currency !== "USD") throw new Error("A product has a currency this shop doesn't sell in");
    const unitPrice = product.price.amount;
    return { productId, sku: product.sku, name: product.name, quantity, unitPrice, lineTotal: times(unitPrice, quantity) };
  });
  const subtotal = sum(lines.map((l) => l.lineTotal));
  const shipping = shippingFor(subtotal);
  return { cartId: cart.id, cartVersion: cart.version, lines, subtotal, shipping, total: sum([subtotal, shipping]) };
}

/**
 * Place an order: check, store, pay, record the outcome. The order is stored before
 * paying, so if anything breaks in between, there is something to put right
 * (`settlePending`) instead of a payment nobody knows about.
 */
export async function placeOrder(c: Checkout, asker: Asker, owner: string, requestKey: string, wish: NewOrder, log: Log) {
  const requestHash = createHash("sha256")
    .update(JSON.stringify([wish.cartVersion, wish.total.amount, wish.addressId, wish.paymentMethod]))
    .digest("hex");
  const earlier = async () => {
    const [found] = await c.db.select().from(orders).where(and(eq(orders.owner, owner), eq(orders.requestKey, requestKey)));
    if (found && found.requestHash !== requestHash) {
      throw new Problem(409, "KEY_REUSED", "This Idempotency-Key belongs to a different order.");
    }
    return found;
  };
  const before = await earlier();
  if (before) return before.id;

  let order: Order;
  try {
    order = await store(c, asker, owner, { requestKey, requestHash }, wish);
  } catch (error) {
    // The same request may have got here twice at once. The other one won, and has
    // perhaps emptied the cart by now.
    const other = await earlier();
    if (other) return other.id;
    throw error;
  }

  let outcome;
  try {
    outcome = await c.payments.pay(order.id, order.total, wish.paymentMethod);
  } catch {
    log.warn({ order: order.reference }, "payment outcome unknown");
  }
  if (outcome) await recordPayment(c.db, order.id, outcome);
  // Also while the outcome is open: or the customer might order the same again.
  if (outcome !== "declined") {
    await c.neighbours.emptyCart(order.cartVersion, asker).catch(() => {
      // The order stands. The cart can't be ordered again in this state.
      log.warn({ order: order.reference }, "cart not emptied");
    });
  }
  return order.id;
}

async function store(
  c: Checkout, asker: Asker, owner: string, request: { requestKey: string; requestHash: string }, wish: NewOrder,
): Promise<Order> {
  // First of all, because it refuses suspended accounts.
  const customerId = await c.neighbours.customerId(asker);
  const [address, now] = await Promise.all([c.neighbours.address(wish.addressId, asker), quote(c, asker)]);
  if (!address) {
    throw new Problem(422, "VALIDATION_ERROR", "One or more fields are invalid.", [
      { field: "addressId", code: "UNKNOWN", message: "There is no such address." },
    ]);
  }
  if (now.cartVersion !== wish.cartVersion || compare(now.total, wish.total.amount) !== 0) {
    throw new Problem(409, "CART_CHANGED", "The cart or a price changed. Check the new total first.");
  }
  try {
    return await c.db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          reference: newReference(), customerId, owner, currency: "USD", address, paymentMethod: wish.paymentMethod, ...request,
          subtotal: now.subtotal, shipping: now.shipping, total: now.total, cartId: now.cartId, cartVersion: now.cartVersion,
        })
        .returning();
      await tx.insert(items).values(now.lines.map((l, position) => ({ orderId: order!.id, position, ...l })));
      await tx.insert(events).values({ orderId: order!.id, version: 1, status: "pending_payment", actor: owner });
      return order!;
    });
  } catch (error) {
    const { constraint_name } = ((error as Error).cause ?? error) as { constraint_name?: string };
    if (constraint_name === "orders_cart_unique") {
      throw new Problem(409, "ALREADY_ORDERED", "This cart has been ordered already.");
    }
    throw error;
  }
}

// 30 letters and digits, without 0/O, 1/I/L and U. Ten of them make guessing and
// accidental repeats practically impossible.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const newReference = () => `NX-${Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;
