import "server-only";
import type { Page } from "@/lib/products/types";
import { callAsUser } from "@/lib/services/client";
import type { Notification } from "./types";

// The Notification Service, as the signed-in person. Its contract is
// services/notification/openapi.json.

export const listNotifications = (query: string) =>
  callAsUser<Page<Notification> & { unread: number }>("GET", `/notifications?${query}`);
export const markRead = (ids: string[]) => callAsUser<void>("POST", "/notifications/read", { body: { ids } });
