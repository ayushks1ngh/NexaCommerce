import { eq } from "drizzle-orm";
import type { Db } from "./db/client.js";
import { fakePayments } from "./db/schema.js";

// What an order needs from a payment provider. Phase 8 puts a real one behind it.

export type Outcome = "approved" | "declined";
export type Payments = {
  /** Take the money, once per order. Throws when the outcome isn't known. */
  pay(orderId: string, amount: string, method: string): Promise<Outcome>;
  /**
   * What became of a payment whose outcome wasn't known? One that never arrived is
   * closed as declined, so that it can't be taken later.
   */
  settle(orderId: string): Promise<Outcome>;
};

/** The choices at checkout. Each always ends the same way. */
export const TEST_METHODS = ["test_approve", "test_decline", "test_timeout"] as const;

/** No real provider, and no money. It remembers what it answered, as a real one would. */
export function fakePaymentProvider(db: Db): Payments {
  const record = async (orderId: string, amount: string, outcome: Outcome) => {
    await db.insert(fakePayments).values({ orderId, amount, outcome }).onConflictDoNothing();
    const [payment] = await db.select().from(fakePayments).where(eq(fakePayments.orderId, orderId));
    return payment!.outcome; // the first answer stands
  };
  return {
    async pay(orderId, amount, method) {
      const outcome = await record(orderId, amount, method === "test_decline" ? "declined" : "approved");
      if (method === "test_timeout") throw new Error("The payment provider didn't answer in time");
      return outcome;
    },
    settle: (orderId) => record(orderId, "0.00", "declined"),
  };
}
