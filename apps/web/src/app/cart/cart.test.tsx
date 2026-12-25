import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { expect, it, vi } from "vitest";
import type { Cart } from "@/lib/cart/client";
import { MAX_QUANTITY, readQuantity } from "@/lib/cart/quantity";
import { CartView } from "./cart-view";

vi.mock("./actions", () => ({ changeQuantity: vi.fn(), removeFromCart: vi.fn() }));

const usd = (amount: string) => ({ amount, currency: "USD" });
const item = {
  productId: "1", name: "Mug", slug: "mug", image: null, quantity: 2, available: true,
  unitPrice: usd("12.00"), lineTotal: usd("24.00"), previousPrice: null,
};
const cart: Cart = { version: 1, items: [item], estimatedTotal: usd("24.00"), current: true };

it("lists products with a price that changed and one that is gone", async () => {
  const items = [
    { ...item, previousPrice: usd("10.00") },
    { ...item, productId: "2", name: "Old Lamp", slug: null, available: false },
  ];
  const { container } = render(<CartView cart={{ ...cart, items }} canOrder />);
  expect(screen.getByRole("link", { name: "Mug" })).toHaveAttribute("href", "/products/mug");
  expect(screen.getByText(/It was \$10\.00/)).toBeInTheDocument();
  expect(screen.getByText(/One product is no longer for sale/)).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Old Lamp" })).toBeNull();
  expect(screen.getByRole("spinbutton", { name: "Quantity of Mug" })).toHaveValue(2);
  expect(screen.queryByRole("spinbutton", { name: /Old Lamp/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Remove.*Old Lamp/ })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Go to checkout" })).toBeNull();
  expect(await axe(container)).toHaveNoViolations();
});

it("says when prices may be old, and when there is nothing", () => {
  const checkout = () => screen.queryByRole("link", { name: "Go to checkout" });
  const { rerender } = render(<CartView cart={cart} canOrder />);
  expect(checkout()).toHaveAttribute("href", "/checkout");
  rerender(<CartView cart={{ ...cart, current: false }} canOrder />);
  expect(screen.getByText(/Current prices can't be loaded/)).toBeInTheDocument();
  expect(checkout()).toBeNull();
  rerender(<CartView cart={{ ...cart, items: [] }} canOrder />);
  expect(screen.getByText(/Your cart is empty/)).toBeInTheDocument();
});

it("takes whole numbers within the service's limit", () => {
  const read = (quantity: string) => {
    const form = new FormData();
    form.set("quantity", quantity);
    return readQuantity(form);
  };
  expect(["1", " 7 ", "20"].map(read)).toEqual([1, 7, 20]);
  expect(["", "0", "21", "-1", "1.5", "1e1", "x"].map(read)).toEqual(Array(7).fill(null));
  const contract = JSON.parse(readFileSync("../../services/cart/openapi.json", "utf8"));
  const { schema } = contract.paths["/v1/carts/current/items/{productId}"].put.requestBody.content["application/json"];
  expect(schema.properties.quantity.maximum).toBe(MAX_QUANTITY);
});
