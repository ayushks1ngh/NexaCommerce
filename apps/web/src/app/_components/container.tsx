import type { ReactNode } from "react";

// Container — layout primitive that centers content and caps its width.
// Server component (no interactivity). Replaces the repeated
// `mx-auto w-full max-w-5xl px-4` pattern used across the shell.
export function Container({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-5xl px-4">{children}</div>;
}
