import type { ReactNode } from "react";

// Card — a raised surface primitive for grouping content (used by the catalog
// in a later sub-phase). Server component. Uses design tokens (surface/border).
export function Card({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4 shadow-sm">
      {children}
    </div>
  );
}
