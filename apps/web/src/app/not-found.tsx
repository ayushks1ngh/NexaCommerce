import Link from "next/link";
import { Button } from "./_components/button";

// Global not-found UI (App Router convention). Rendered when notFound() is
// called (e.g. an unknown product slug) or a route does not match.
export default function NotFound() {
  return (
    <section aria-labelledby="notfound-heading" className="max-w-xl">
      <p className="text-sm font-medium text-muted">404</p>
      <h1
        id="notfound-heading"
        className="mt-1 text-3xl font-semibold tracking-tight"
      >
        Page not found
      </h1>
      <p className="mt-4 text-muted">
        The page you are looking for does not exist or may have been moved.
      </p>
      <div className="mt-6">
        <Link href="/">
          <Button>Back to home</Button>
        </Link>
      </div>
    </section>
  );
}
