"use server";

import { revalidatePath } from "next/cache";
import type { ButtonState } from "@/app/_components/action-button";
import { requireUser } from "@/lib/auth/session";
import * as cart from "@/lib/cart/client";
import { MAX_QUANTITY, readQuantity } from "@/lib/cart/quantity";
import { unlessDown, type Result } from "@/lib/services/client";

// Anyone can send a POST to these. The service takes the person from the access
// token, so nobody can reach another cart.

const UNAVAILABLE = "We couldn't change your cart right now. Please try again in a moment.";
const HOW_MANY = `Enter a number from 1 to ${MAX_QUANTITY}.`;
const MESSAGES: Record<string, string> = {
  PRODUCT_UNAVAILABLE: "This product is no longer for sale.",
  CART_FULL: "Your cart can't hold more different products.",
};
const messageFor = (result: Result<unknown> | null) =>
  result && !result.ok ? (MESSAGES[result.code] ?? UNAVAILABLE) : UNAVAILABLE;

export type AddState = { added?: number; message?: string };

/** Add to what is already in the cart. */
export async function addToCart(
  productId: string,
  path: string,
  _previous: AddState,
  form: FormData
): Promise<AddState> {
  await requireUser(path);
  const more = readQuantity(form);
  if (more === null) return { message: HOW_MANY };

  const result = await unlessDown(async () => {
    // The service only knows "set to". If the cart changed since it was read, the
    // sum is wrong and gets refused, so it is worked out again.
    for (let attempt = 1; ; attempt++) {
      const current = await cart.getCart({ inAction: true });
      if (!current.ok) return current;
      const before = current.data.items.find((i) => i.productId === productId)?.quantity ?? 0;
      if (before + more > MAX_QUANTITY) return { tooMany: before };
      const saved = await cart.setQuantity(productId, before + more, current.data.version);
      if (saved.ok || saved.code !== "CHANGED_MEANWHILE" || attempt === 3) return saved;
    }
  });
  if (result && "tooMany" in result) {
    return { message: `You can buy at most ${MAX_QUANTITY}. Your cart already has ${result.tooMany}.` };
  }
  if (!result?.ok) return { message: messageFor(result) };
  revalidatePath("/cart");
  return { added: more };
}

export type QuantityState = { message?: string };

export async function changeQuantity(
  productId: string,
  _previous: QuantityState,
  form: FormData
): Promise<QuantityState> {
  await requireUser("/cart");
  const quantity = readQuantity(form);
  if (quantity === null) return { message: HOW_MANY };
  const result = await unlessDown(() => cart.setQuantity(productId, quantity));
  if (!result?.ok) return { message: messageFor(result) };
  revalidatePath("/cart");
  return {};
}

export async function removeFromCart(productId: string): Promise<ButtonState> {
  await requireUser("/cart");
  const result = await unlessDown(() => cart.removeItem(productId));
  if (!result?.ok) return { message: messageFor(result) };
  revalidatePath("/cart");
  return {};
}
