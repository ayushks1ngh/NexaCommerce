import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { ProductCard } from "./product-card";
import type { Product } from "../../../lib/products/types";

const inStock: Product = {
  id: "test-1",
  sku: "TST-001",
  name: "Test Product",
  slug: "test-product",
  description: "A product used in tests.",
  price: { amount: "9.99", currency: "USD" },
  categoryId: "cat-apparel",
  availability: "in_stock",
};

const outOfStock: Product = {
  ...inStock,
  id: "test-2",
  slug: "test-product-oos",
  availability: "out_of_stock",
};

describe("ProductCard", () => {
  it("renders name, price, and a link to the detail route (normal case)", () => {
    render(<ProductCard product={inStock} />);
    expect(
      screen.getByRole("link", { name: "Test Product" })
    ).toHaveAttribute("href", "/products/test-product");
    expect(screen.getByText("$9.99")).toBeInTheDocument();
    expect(screen.getByText("In stock")).toBeInTheDocument();
  });

  it("shows an out-of-stock indicator in text (not color alone)", () => {
    render(<ProductCard product={outOfStock} />);
    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<ProductCard product={inStock} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
