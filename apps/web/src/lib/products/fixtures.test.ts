import { describe, it, expect } from "vitest";
import {
  getAllProducts,
  getProductBySlug,
  getCategoryById,
} from "./fixtures";

describe("product fixtures", () => {
  it("returns all products", () => {
    expect(getAllProducts().length).toBeGreaterThan(0);
  });

  it("finds a product by a known slug (normal case)", () => {
    const product = getProductBySlug("classic-cotton-t-shirt");
    expect(product?.name).toBe("Classic Cotton T-Shirt");
  });

  it("returns undefined for an unknown slug (negative case)", () => {
    expect(getProductBySlug("does-not-exist")).toBeUndefined();
  });

  it("finds a category by id", () => {
    expect(getCategoryById("cat-apparel")?.name).toBe("Apparel");
  });

  it("every product references an existing category (invariant)", () => {
    for (const product of getAllProducts()) {
      expect(getCategoryById(product.categoryId)).toBeDefined();
    }
  });
});
