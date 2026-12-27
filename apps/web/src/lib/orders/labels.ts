import type { OrderStatus } from "./types";

export const STATUS: Record<OrderStatus, string> = {
  pending_payment: "Waiting for payment",
  payment_failed: "Payment declined",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
};

/** How a payment ends in the preview, until Razorpay is connected. */
export const PAYMENT: Record<string, string> = {
  test_approve: "Succeeds",
  test_decline: "Is declined",
  test_timeout: "Gets no answer at first",
};
