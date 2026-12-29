import { createHash, randomInt } from "node:crypto";
import { compare, Problem, sum, times } from "@nexacommerce/service-kit";
import { and, eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { events, items, orders, type Order } from "./db/schema.js";
import type { Asker, Neighbours } from "./neighbours.js";
import type { Payments } from "./payments.js";
import type { NewOrder } from "./schemas.js";
import { recordPayment } from "./orders.js";
import type { Stock } from "./stock.js";
import { shippingFor } from "./shipping.js";

export type Checkout = { db: Db; neighbours: Neighbours; payments: Payments; stock: Stock };
type Log = { warn(details: object, message: string): void };

/** What the cart costs now, from the services that decide it. */
export async function quote({ neighbours, stock }: Checkout, asker: Asker) {
  const cart = await neighbours.cart(asker);
  if (!cart.id || cart.items.length === 0) throw new Problem(409, "CART_EMPTY", "The cart is empty.");
  const ids = cart.items.map((i) => i.productId);
  const [products, available] = await Promise.all([
    neighbours.products(ids, asker.requestId),
    stock.available(ids, asker.requestId),
  ]);
  const lines = cart.items.map(({ productId, quantity }) => {
    const product = products.get(productId);
    if (!product) throw new Problem(409, "PRODUCT_UNAVAILABLE", "Something in the cart is no longer for sale.");
    if (product.price.currency !== "USD") throw new Error("A product has a currency this shop doesn't sell in");
    const unitPrice = product.price.amount;
    const line = { productId, sku: product.sku, name: product.name, quantity, unitPrice, lineTotal: times(unitPrice, quantity) };
    return { ...line, available: available.get(productId) ?? 0 };
  });
  const subtotal = sum(lines.map((l) => l.lineTotal));
  const shipping = shippingFor(subtotal);
  return { cartId: cart.id, cartVersion: cart.version, lines, subtotal, shipping, total: sum([subtotal, shipping]) };
}

/**
 * Place an order: check, hold the stock, store, pay, record the outcome. Everything
 * can break in between. An order that was stored is settled later (`settlePending`),
 * and stock that is held for no order is given back (`settleStock`).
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
  if (outcome) {
    await recordPayment(c.db, order.id, outcome, asker.requestId);
    await (outcome === "approved" ? c.stock.sell(order.id) : c.stock.giveBack(order.id)).catch(() => {
      log.warn({ order: order.reference }, "stock not settled yet");
    });
  }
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
  // The same for a repeated request, so that it doesn't hold the stock twice.
  const id = orderId(owner, request.requestKey);
  await c.stock.hold(id, now.lines.map(({ productId, quantity }) => ({ productId, quantity })), asker.requestId);
  try {
    return await c.db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          id, reference: newReference(), customerId, owner, currency: "USD", address, paymentMethod: wish.paymentMethod, ...request,
          subtotal: now.subtotal, shipping: now.shipping, total: now.total, cartId: now.cartId, cartVersion: now.cartVersion,
        })
        .returning();
      await tx.insert(items).values(now.lines.map(({ available: _, ...l }, position) => ({ orderId: id, position, ...l })));
      await tx.insert(events).values({ orderId: id, version: 1, status: "pending_payment", actor: owner });
      return order!;
    });
  } catch (error) {
    const { constraint_name } = ((error as Error).cause ?? error) as { constraint_name?: string };
    // Another request took the cart. If it was this one, sent twice, the stock is that
    // order's; `settleStock` tells the difference, so nothing is given back here.
    if (constraint_name === "orders_cart_unique") {
      throw new Problem(409, "ALREADY_ORDERED", "This cart has been ordered already.");
    }
    throw error;
  }
}

/** An ID that follows from the request. */
function orderId(owner: string, requestKey: string) {
  const hash = createHash("sha256").update(`${requestKey} ${owner}`).digest("hex");
  // Marked as a UUID of version 8: made by our own rule.
  return hash.slice(0, 32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, "$1-$2-8$3-8$4-$5");
}

// 30 letters and digits, without 0/O, 1/I/L and U. Ten of them make guessing and
// accidental repeats practically impossible.
const LETTERS = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const newReference = () => `NX-${Array.from({ length: 10 }, () => LETTERS[randomInt(LETTERS.length)]).join("")}`;
