"use client";

// Route error boundary (App Router convention). MUST be a client component —
// it receives the thrown error and a `reset` function to retry rendering the
// segment. This catches unexpected runtime errors and shows a recoverable,
// accessible message instead of a blank screen.
//
// We intentionally do NOT render the raw error message to the user (it may leak
// internal detail). A real app would also log `error` to a server/telemetry
// sink — deferred to a later observability phase.

import { useEffect } from "react";
import { Button } from "./_components/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Placeholder for future telemetry. Avoid logging sensitive data.
    console.error("Unhandled route error:", error.digest ?? error.message);
  }, [error]);

  return (
    <section aria-labelledby="error-heading" className="max-w-xl">
      <h1
        id="error-heading"
        role="alert"
        className="text-3xl font-semibold tracking-tight"
      >
        Something went wrong
      </h1>
      <p className="mt-4 text-muted">
        An unexpected error occurred while loading this page. You can try again.
      </p>
      <div className="mt-6">
        <Button onClick={() => reset()}>Try again</Button>
      </div>
    </section>
  );
}
