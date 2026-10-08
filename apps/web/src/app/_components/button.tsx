import type { ButtonHTMLAttributes } from "react";

// Button — accessible action primitive. Server component (presentational;
// consumers can wrap it or attach client handlers from a client component).
//
// Accessibility notes:
// - Renders a real <button> so it is keyboard-operable and announced correctly.
// - Uses `focus-visible` with a design-token ring so keyboard focus is clearly
//   visible (WCAG 2.4.7) without showing a ring on mouse clicks.
// - `disabled` styling communicates state without relying on color alone
//   (reduced opacity + not-allowed cursor + the native disabled semantics).

type ButtonProps = {
  variant?: "primary" | "secondary";
} & ButtonHTMLAttributes<HTMLButtonElement>;

const base =
  "inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed";

const variants = {
  primary: "bg-primary text-primary-foreground hover:opacity-90",
  secondary:
    "border border-border bg-surface text-foreground hover:bg-foreground/5",
} as const;

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${base} ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
