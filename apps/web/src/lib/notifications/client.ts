import "server-only";
import type { Page } from "@/lib/products/types";
import { callAsUser } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";
import type { Notification } from "./types";

// The Notification Service, as the signed-in person. Its contract is
// services/notification/openapi.json.

export const hasNotifications = () => servicesConfig().notifications !== null;

const url = (path: string) => `${servicesConfig().notifications}/v1/notifications${path}`;

export const listNotifications = (query: string) =>
  callAsUser<Page<Notification> & { unread: number }>("GET", url(`?${query}`));
export const markRead = (ids: string[]) => callAsUser<void>("POST", url("/read"), { body: { ids } });
