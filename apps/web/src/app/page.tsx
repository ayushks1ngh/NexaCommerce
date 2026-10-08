export default function Home() {
  return (
    <section aria-labelledby="home-heading">
      <h1 id="home-heading" className="text-3xl font-semibold tracking-tight">
        NexaCommerce
      </h1>
      <p className="mt-4 max-w-prose text-zinc-600 dark:text-zinc-400">
        A learning-focused, production-oriented commerce platform, built one
        small increment at a time. This is the frontend application shell; the
        product catalog and detail experiences are added in later sub-phases.
      </p>
    </section>
  );
}
