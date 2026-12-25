import type { OrderStatus } from "./types";

export const STATUS: Record<OrderStatus, string> = {
  pending_payment: "Waiting for payment",
  payment_failed: "Payment declined",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
};

/** The fake payments, until there is a real provider. */
export const PAYMENT: Record<string, string> = {
  test_approve: "Test payment that is approved",
  test_decline: "Test payment that is declined",
  test_timeout: "Test payment that gets no answer at first",
};
