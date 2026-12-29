"use server";

import { revalidatePath } from "next/cache";
import type { ButtonState } from "@/app/_components/action-button";
import { requireUser } from "@/lib/auth/session";
import { markRead } from "@/lib/notifications/client";
import { unlessDown } from "@/lib/services/client";

/** Those that were on the page. The service ignores what isn't this person's. */
export async function markAsRead(ids: string[]): Promise<ButtonState> {
  await requireUser("/account/messages");
  const result = await unlessDown(() => markRead(ids));
  if (!result?.ok) return { message: "We couldn't save this right now. Please try again in a moment." };
  revalidatePath("/account/messages");
  return {};
}
