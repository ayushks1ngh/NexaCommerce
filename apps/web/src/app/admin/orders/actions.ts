"use server";

import { revalidatePath } from "next/cache";
import type { ButtonState } from "@/app/_components/action-button";
import { requireRole } from "@/lib/auth/session";
import { moveOrder } from "@/lib/orders/client";
import { unlessDown } from "@/lib/services/client";

const MESSAGES: Record<string, string> = {
  MISSING_PERMISSION: "Your account doesn't have the permission for this.",
  NOT_POSSIBLE: "This isn't possible any more. Please reload the page.",
};

export async function move(id: string, status: string): Promise<ButtonState> {
  await requireRole("admin", "/admin/orders");
  const result = await unlessDown(() => moveOrder(id, status));
  if (!result?.ok) {
    return { message: MESSAGES[result?.code ?? ""] ?? "We couldn't save this right now. Please try again in a moment." };
  }
  revalidatePath(`/admin/orders/${id}`);
  return {};
}
