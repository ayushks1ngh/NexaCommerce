// Loading UI for the /products segment (App Router `loading.tsx` convention).
// Next shows this automatically while the segment's server work is in flight
// (e.g. during navigation / streaming). It is an accessible, announced
// placeholder rather than a blank screen.
export default function ProductsLoading() {
  return (
    <section aria-labelledby="products-loading-heading">
      <h1
        id="products-loading-heading"
        className="text-2xl font-semibold tracking-tight"
      >
        Products
      </h1>
      <p role="status" className="mt-2 text-sm text-muted">
        Loading products…
      </p>

      {/* Skeleton placeholders mirror the catalog grid shape. aria-hidden so
          screen readers rely on the status message above, not the skeletons. */}
      <ul
        aria-hidden="true"
        className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <li key={i}>
            <div className="h-32 animate-pulse rounded-lg border border-border bg-foreground/5" />
          </li>
        ))}
      </ul>
    </section>
  );
}
