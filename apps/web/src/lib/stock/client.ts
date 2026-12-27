import "server-only";
import { call, callAsUser } from "@/lib/services/client";
import { servicesConfig } from "@/lib/services/config";

// The Inventory Service. Its contract is services/inventory/openapi.json.

export type Availability = {
  productId: string;
  availability: "in_stock" | "low" | "out_of_stock";
  /** How many, when there are only a few. */
  left: number | null;
};
export type Level = { productId: string; onHand: number; reserved: number; available: number };
export type Reason = "received" | "returned" | "counted" | "damaged" | "lost";
export type Stock = Level & {
  movements: {
    id: string;
    change: number;
    onHand: number;
    reason: Reason | "sold";
    note: string | null;
    actor: string | null;
    orderId: string | null;
    at: string;
  }[];
};
export type Adjustment = { change: number; reason: string; note?: string };

const url = (path: string) => `${servicesConfig().stock}/v1${path}`;
const one = (id: string) => `/admin/stock/${encodeURIComponent(id)}`;

export const hasStock = () => servicesConfig().stock !== null;
/** Staff act as themselves, so this needs access tokens as well as the service. */
export const canManageStock = () => hasStock() && servicesConfig().audience !== null;

/** Never from a cache: it can change with every order. */
export const getAvailability = (ids: string[]) =>
  call<{ items: Availability[] }>("GET", url(`/stock?ids=${ids.join(",")}`));

export const getLevels = (ids: string[]) =>
  callAsUser<{ items: Level[] }>("GET", url(`/admin/stock?ids=${ids.join(",")}`));
export const getStock = (id: string) => callAsUser<Stock>("GET", url(one(id)));
/** `key` makes repeating it safe: the same key never counts twice. */
export const adjustStock = (id: string, adjustment: Adjustment, key: string) =>
  callAsUser<Stock>("POST", url(`${one(id)}/adjustments`), {
    body: adjustment,
    headers: { "idempotency-key": key },
  });
