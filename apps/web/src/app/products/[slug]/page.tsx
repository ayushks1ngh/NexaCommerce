import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "../../_components/button";
import { formatMoney } from "../../../lib/format";
import {
  getAllProducts,
  getCategoryById,
  getProductBySlug,
} from "../../../lib/products/fixtures";

// Pre-generate a static page for every known product slug. Because the fixture
// set is finite and known at build time, each detail page becomes fully static
// (no request-time param dependency). Unknown slugs fall through to notFound().
export function generateStaticParams() {
  return getAllProducts().map((product) => ({ slug: product.slug }));
}

// Generate per-product <title>/description from the fixture. Runs on the server.
export async function generateMetadata({
  params,
}: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = getProductBySlug(slug);
  if (!product) {
    return { title: "Product not found" };
  }
  return {
    title: product.name,
    description: product.description,
  };
}

export default async function ProductDetailPage({
  params,
}: PageProps<"/products/[slug]">) {
  // Reading `params` makes this route depend on request-time data. Under Next 16
  // Cache Components the route is partial-prerendered; the fixture lookup is a
  // synchronous in-repo call (no network/data fetching).
  const { slug } = await params;
  const product = getProductBySlug(slug);

  // Unknown slug → render the framework's not-found UI (custom 404 UX is 1H).
  if (!product) {
    notFound();
  }

  const category = getCategoryById(product.categoryId);
  const soldOut = product.availability === "out_of_stock";

  return (
    <article aria-labelledby="product-heading" className="max-w-2xl">
      {category ? (
        <p className="text-xs uppercase tracking-wide text-muted">
          {category.name}
        </p>
      ) : null}

      <h1
        id="product-heading"
        className="mt-1 text-3xl font-semibold tracking-tight"
      >
        {product.name}
      </h1>

      <p className="mt-2 text-sm text-muted">SKU: {product.sku}</p>

      <p className="mt-6 text-base leading-7">{product.description}</p>

      <div className="mt-8 flex items-center gap-4">
        <span className="text-2xl font-semibold">
          {formatMoney(product.price)}
        </span>
        <span
          className={
            soldOut
              ? "text-sm font-medium text-muted"
              : "text-sm font-medium text-primary"
          }
        >
          {soldOut ? "Out of stock" : "In stock"}
        </span>
      </div>

      <div className="mt-6">
        {/* The Button primitive is shown here in a disabled, non-functional
            state. Add-to-cart is a later roadmap phase (no cart in Phase 1);
            disabling communicates that without pretending functionality
            exists. */}
        <Button disabled aria-disabled="true">
          Add to cart (coming soon)
        </Button>
      </div>
    </article>
  );
}
