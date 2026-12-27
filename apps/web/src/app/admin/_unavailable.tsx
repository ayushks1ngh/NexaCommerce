import type { Result } from "@/lib/services/client";

const TASKS = {
  "Product Service": "manage the catalog",
  "Order Service": "manage orders",
  "Inventory Service": "see the stock",
};

type UnavailableProps = { result: Result<unknown> | null; service?: keyof typeof TASKS };

/** Why an admin page has nothing to show. `result` is null when the service is down. */
export function Unavailable({ result, service = "Product Service" }: UnavailableProps) {
  return (
    <p role="status" className="mt-6 rounded-md border border-border p-4 text-sm">
      {result && !result.ok && result.code === "MISSING_PERMISSION"
        ? `Your account has the admin role, but not the permission to ${TASKS[service]}. See docs/AUTH0_SETUP.md, section 5.`
        : `The ${service} can't be reached or isn't configured.`}
    </p>
  );
}
