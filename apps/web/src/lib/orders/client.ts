import "server-only";
import { cache } from "react";
import type { Page } from "@/lib/products/types";
import { callAsUser } from "@/lib/services/client";
import type { AdminOrder, NewOrder, Order, OrderSummary, Quote } from "./types";

// The Order Service, as the signed-in person. Its contract is
// services/order/openapi.json.

const one = (id: string) => `/orders/${encodeURIComponent(id)}`;

export const getQuote = () => callAsUser<Quote>("GET", "/checkout");
/** `key` makes repeating it safe: the same key never places a second order. */
export const placeOrder = (order: NewOrder, key: string) =>
  callAsUser<Order>("POST", "/orders", {
    body: order,
    headers: { "idempotency-key": key },
    // It asks three other services in turn.
    timeoutMs: 10_000,
  });
export const listOrders = (query: string) =>
  callAsUser<Page<OrderSummary>>("GET", `/orders?${query}`);
export const getOrder = cache((id: string) => callAsUser<Order>("GET", one(id)));

export const listAllOrders = (query: string) =>
  callAsUser<Page<OrderSummary>>("GET", `/admin/orders?${query}`);
export const getAnyOrder = (id: string) => callAsUser<AdminOrder>("GET", `/admin${one(id)}`);
export const moveOrder = (id: string, status: string) =>
  callAsUser<AdminOrder>("POST", `/admin${one(id)}/transitions`, { body: { status } });
