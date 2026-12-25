import type { Result } from "@/lib/services/client";

type UnavailableProps = { result: Result<unknown> | null; service?: "Product Service" | "Order Service" };

/** Why an admin page has nothing to show. `result` is null when the service is down. */
export function Unavailable({ result, service = "Product Service" }: UnavailableProps) {
  const task = service === "Product Service" ? "manage the catalog" : "manage orders";
  return (
    <p role="status" className="mt-6 rounded-md border border-border p-4 text-sm">
      {result && !result.ok && result.code === "MISSING_PERMISSION"
        ? `Your account has the admin role, but not the permission to ${task}. See docs/AUTH0_SETUP.md, section 5.`
        : `The ${service} can't be reached or isn't configured.`}
    </p>
  );
}
