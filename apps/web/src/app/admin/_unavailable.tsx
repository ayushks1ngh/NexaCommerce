import type { Result } from "@/lib/services/client";

/** Why an admin page has nothing to show. `result` is null when the service is down. */
export function Unavailable({ result }: { result: Result<unknown> | null }) {
  return (
    <p role="status" className="mt-6 rounded-md border border-border p-4 text-sm">
      {result && !result.ok && result.code === "MISSING_PERMISSION"
        ? "Your account has the admin role, but not the permission to manage the catalog. See docs/AUTH0_SETUP.md, section 5."
        : "The Product Service can't be reached or isn't configured."}
    </p>
  );
}
