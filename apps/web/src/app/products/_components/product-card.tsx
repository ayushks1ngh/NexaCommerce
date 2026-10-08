import Link from "next/link";
import { Card } from "../../_components/card";
import { formatMoney } from "../../../lib/format";
import { getCategoryById } from "../../../lib/products/fixtures";
import type { Product } from "../../../lib/products/types";

// Presentational card for a single product in the catalog grid.
// Server component — purely derived from props, no interactivity.
export function ProductCard({ product }: { product: Product }) {
  const category = getCategoryById(product.categoryId);
  const soldOut = product.availability === "out_of_stock";

  return (
    <Card>
      <article className="flex h-full flex-col gap-2">
        <h3 className="text-base font-semibold tracking-tight">
          {/* The whole card title links to the product detail route. The slug
              is used as the route identifier. */}
          <Link
            href={`/products/${product.slug}`}
            className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {product.name}
          </Link>
        </h3>

        {category ? (
          <p className="text-xs uppercase tracking-wide text-muted">
            {category.name}
          </p>
        ) : null}

        <p className="line-clamp-2 text-sm text-muted">{product.description}</p>

        <div className="mt-auto flex items-center justify-between pt-2">
          <span className="font-medium">{formatMoney(product.price)}</span>
          {/* Availability is communicated with text, not color alone
              (WCAG 1.4.1). */}
          <span
            className={
              soldOut
                ? "text-xs font-medium text-muted"
                : "text-xs font-medium text-primary"
            }
          >
            {soldOut ? "Out of stock" : "In stock"}
          </span>
        </div>
      </article>
    </Card>
  );
}
