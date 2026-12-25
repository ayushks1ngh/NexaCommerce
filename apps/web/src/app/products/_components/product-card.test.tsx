import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { expect, it } from "vitest";
import type { Product } from "@/lib/products/types";
import { ProductCard } from "./product-card";

const product: Product = {
  id: "1",
  sku: "TST-001",
  name: "Test Product",
  slug: "test-product",
  description: "Used in tests.",
  price: { amount: "9.99", currency: "USD" },
  image: { url: "https://img.example/a.jpg", alt: "A test product" },
  category: { id: "c", name: "Things", slug: "things" },
};

it("shows name, price, category and picture, and links to the product", async () => {
  const { container } = render(<ProductCard product={product} />);
  expect(screen.getByRole("link", { name: "Test Product" })).toHaveAttribute("href", "/products/test-product");
  expect(screen.getByText("$9.99")).toBeInTheDocument();
  expect(screen.getByText("Things")).toBeInTheDocument();
  expect(screen.getByRole("img", { name: "A test product" })).toBeInTheDocument();
  expect(await axe(container)).toHaveNoViolations();
});

it("works without a picture", () => {
  render(<ProductCard product={{ ...product, image: null }} />);
  expect(screen.queryByRole("img")).toBeNull();
});
