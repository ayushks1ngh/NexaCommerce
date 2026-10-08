import type { Metadata } from "next";
import { getAllProducts } from "../../lib/products/fixtures";
import { ProductCard } from "./_components/product-card";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse the NexaCommerce product catalog.",
};

export default function ProductsPage() {
  const products = getAllProducts();

  return (
    <section aria-labelledby="products-heading">
      <h1 id="products-heading" className="text-2xl font-semibold tracking-tight">
        Products
      </h1>

      {products.length === 0 ? (
        // Empty state: explicit, friendly message rather than a bare empty grid.
        <p className="mt-4 text-muted">
          No products are available right now. Please check back later.
        </p>
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            {products.length} product{products.length === 1 ? "" : "s"} from
            fixture data.
          </p>

          <ul
            role="list"
            className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            {products.map((product) => (
              <li key={product.id}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
