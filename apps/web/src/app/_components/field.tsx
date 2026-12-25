import type { InputHTMLAttributes } from "react";

// A labelled text field. An error is tied to its input, so a screen reader
// announces it with the field, not only somewhere on the page.

export const inputStyle =
  "mt-1 block w-full rounded-md border border-border bg-surface px-3 py-2 text-base text-foreground aria-invalid:border-red-700 dark:aria-invalid:border-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type FieldProps = {
  label: string;
  name: string;
  error?: string;
  help?: string;
} & InputHTMLAttributes<HTMLInputElement>;

export function Field({ label, name, error, help, required, ...input }: FieldProps) {
  return (
    <div>
      <label htmlFor={name} className="text-sm font-medium">
        {label}
        {!required && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      <input
        id={name}
        name={name}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [help && `${name}-help`, error && `${name}-error`].filter(Boolean).join(" ") || undefined
        }
        className={inputStyle}
        {...input}
      />
      {help && (
        <p id={`${name}-help`} className="mt-1 text-sm text-muted">
          {help}
        </p>
      )}
      <FieldError name={name} error={error} />
    </div>
  );
}

export function FieldError({ name, error }: { name: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${name}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">
      {error}
    </p>
  );
}
