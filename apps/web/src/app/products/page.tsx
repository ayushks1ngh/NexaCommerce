import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse the NexaCommerce product catalog.",
};

export default function ProductsPage() {
  return (
    <section aria-labelledby="products-heading">
      <h1 id="products-heading" className="text-2xl font-semibold tracking-tight">
        Products
      </h1>
      <p className="mt-4 max-w-prose text-zinc-600 dark:text-zinc-400">
        The product catalog will appear here. This is a structural placeholder;
        the typed product model and catalog listing are added in later
        sub-phases.
      </p>
    </section>
  );
}
