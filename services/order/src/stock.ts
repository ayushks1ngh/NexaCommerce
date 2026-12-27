import { ask, asService, Problem, type Answer } from "@nexacommerce/service-kit";

// The Inventory Service, asked as a service: stock also has to be sold or given
// back when no customer is there to ask for it.

export type Wanted = { productId: string; quantity: number };
export type Stock = {
  /** How many can be bought, by product. */
  available(ids: string[], requestId: string): Promise<Map<string, number>>;
  /** Promise all of it to this order, or refuse with OUT_OF_STOCK. Repeating it is safe. */
  hold(orderId: string, items: Wanted[], requestId: string): Promise<void>;
  /** The order is paid. */
  sell(orderId: string): Promise<void>;
  /** The order won't happen. */
  giveBack(orderId: string): Promise<void>;
  /** Orders whose stock has been held for longer than this. */
  heldFor(seconds: number): Promise<string[]>;
};

const unavailable = () => new Problem(503, "CHECKOUT_UNAVAILABLE", "Ordering isn't possible right now.");

export function inventoryService(origin: string, key: string): Stock {
  const authorization = asService(key);
  const url = (path: string) => `${origin}/internal${path}`;
  const expect = <T>(answer: Answer) => {
    if (answer.ok) return answer.data as T;
    // The key is wrong, or the two services disagree about an order. The cause is for
    // the log, not for customers.
    throw Object.assign(unavailable(), { cause: `Inventory Service: ${answer.code}` });
  };
  const finish = async (orderId: string, step: string) =>
    void expect(await ask(url(`/reservations/${orderId}/${step}`), unavailable, { method: "POST", authorization, requestId: orderId }));
  return {
    async available(ids, requestId) {
      const { items } = expect<{ items: { productId: string; available: number }[] }>(
        await ask(url(`/stock?ids=${ids.join(",")}`), unavailable, { authorization, requestId }),
      );
      return new Map(items.map((i) => [i.productId, i.available]));
    },
    async hold(orderId, items, requestId) {
      const answer = await ask(url(`/reservations/${orderId}`), unavailable, { method: "PUT", body: { items }, authorization, requestId });
      if (!answer.ok && answer.code === "OUT_OF_STOCK") {
        throw new Problem(409, "OUT_OF_STOCK", "There isn't enough of everything any more.");
      }
      expect(answer);
    },
    sell: (orderId) => finish(orderId, "commit"),
    giveBack: (orderId) => finish(orderId, "release"),
    async heldFor(seconds) {
      return expect<{ ids: string[] }>(await ask(url(`/reservations?heldForSeconds=${seconds}`), unavailable, { authorization, requestId: "stock-clean-up" })).ids;
    },
  };
}
