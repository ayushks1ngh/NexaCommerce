import type { Money } from "@/lib/products/types";
import type { Address } from "@/lib/users/types";

// Orders as the Order Service describes them (services/order/openapi.json).

export type OrderStatus = "pending_payment" | "payment_failed" | "confirmed" | "shipped" | "delivered";
export type OrderItem = {
  productId: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: Money;
  lineTotal: Money;
};
export type Sums = { subtotal: Money; shipping: Money; total: Money };
export type Quote = Sums & { cartVersion: number; items: (OrderItem & { available: number })[] };

export type OrderSummary = {
  id: string;
  /** For people, e.g. NX-7KQ2M9XWPA. */
  reference: string;
  status: OrderStatus;
  total: Money;
  createdAt: string;
  itemCount: number;
};
type Step = { status: OrderStatus; at: string };
export type Order = Omit<OrderSummary, "itemCount"> &
  Sums & {
    items: OrderItem[];
    address: Omit<Address, "id" | "isDefault">;
    paymentMethod: string;
    timeline: Step[];
  };
export type AdminOrder = Omit<Order, "timeline"> & {
  customerId: string;
  timeline: (Step & { actor: string | null })[];
  /** What staff can change it to. */
  nextStatuses: OrderStatus[];
};

export type NewOrder = {
  cartVersion: number;
  total: Money;
  addressId: string;
  paymentMethod: string;
};
