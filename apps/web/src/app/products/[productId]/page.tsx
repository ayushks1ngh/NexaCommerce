import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Product",
  description: "View a NexaCommerce product.",
};

// Structural placeholder for the dynamic product-detail route.
// The route segment `[productId]` establishes the URL shape (/products/:id).
// Reading and rendering the actual `productId` param — and the data it maps
// to — belongs to the product-detail and data-fetching sub-phases (1G/1H),
// where request-time data access is designed deliberately. Keeping this page
// static here keeps 1B purely structural.
export default function ProductDetailPage() {
  return (
    <section aria-labelledby="product-detail-heading">
      <h1
        id="product-detail-heading"
        className="text-2xl font-semibold tracking-tight"
      >
        Product detail
      </h1>
      <p className="mt-4 max-w-prose text-zinc-600 dark:text-zinc-400">
        An individual product&apos;s details will appear here. This is a
        structural placeholder for the dynamic{" "}
        <code className="rounded bg-black/[.06] px-1.5 py-0.5 font-mono text-[0.9em] dark:bg-white/[.08]">
          /products/[productId]
        </code>{" "}
        route; the typed product model and detail view are added in later
        sub-phases.
      </p>
    </section>
  );
}
