import Link from "next/link";

export default function Home() {
  return (
    <section aria-labelledby="home-heading">
      <h1 id="home-heading" className="text-3xl font-semibold tracking-tight">
        NexaCommerce
      </h1>
      <p className="mt-4 max-w-prose text-muted">
        A learning-focused, production-oriented shop, built one small step at a
        time. You can browse the catalog, fill a cart and place test orders. No money is taken and nothing is sent.
      </p>
      <p className="mt-6">
        <Link href="/products" className="underline underline-offset-4">
          Browse the products
        </Link>
      </p>
    </section>
  );
}
