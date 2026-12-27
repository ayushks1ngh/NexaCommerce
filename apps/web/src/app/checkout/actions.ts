"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { placeOrder } from "@/lib/orders/client";
import type { Money } from "@/lib/products/types";
import { unlessDown } from "@/lib/services/client";

/** What the customer sees and agrees to. */
export type Offer = { cartVersion: number; total: Money; key: string };
export type CheckoutState = {
  message?: string;
  /** There may be an order already, so show the way to it. */
  seeOrders?: boolean;
  addressId?: string;
  paymentMethod?: string;
  /** Set when an attempt may have gone through: the next one has to use the same key. */
  key?: string;
};

const MESSAGES: Record<string, string> = {
  CART_CHANGED: "Your cart or a price changed. Please check the new total, then order again.",
  OUT_OF_STOCK: "Something in your cart has just sold out. Please check your cart.",
  ALREADY_ORDERED: "You have ordered this cart already. You find it under your orders.",
  KEY_REUSED: "An earlier attempt may have gone through. Please check your orders first.",
  ACCOUNT_SUSPENDED: "This account is suspended and can't order. Please contact support.",
  VALIDATION_ERROR: "Please choose an address and a payment.",
};

// Anyone can send a POST to this, with any offer. The service compares it with
// the cart and current prices, and takes the person from the access token.
export async function order(offer: Offer, previous: CheckoutState, form: FormData): Promise<CheckoutState> {
  await requireUser("/checkout");
  const chosen = {
    addressId: String(form.get("addressId") ?? ""),
    paymentMethod: String(form.get("paymentMethod") ?? ""),
  };
  const key = previous.key ?? offer.key;
  const { cartVersion, total } = offer;
  const result = await unlessDown(() => placeOrder({ cartVersion, total, ...chosen }, key));
  if (!result) {
    return {
      ...chosen,
      key,
      seeOrders: true,
      message: "We couldn't confirm your order. You can safely try again: it won't be placed twice.",
    };
  }
  revalidatePath("/checkout");
  if (!result.ok) {
    return {
      ...chosen,
      seeOrders: ["ALREADY_ORDERED", "KEY_REUSED"].includes(result.code),
      message: MESSAGES[result.code] ?? "This order wasn't possible.",
    };
  }
  revalidatePath("/cart");
  redirect(`/orders/${result.data.id}`);
}
