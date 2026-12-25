"use client";

import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import type { ButtonState } from "../actions";

// A button that changes one thing on the server. `description` completes the
// label for screen readers when several such buttons are on a page.

type ActionButtonProps = {
  action: () => Promise<ButtonState>;
  description?: string;
  children: string;
};

export function ActionButton({ action, description, children }: ActionButtonProps) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <Button type="submit" variant="secondary" disabled={pending}>
        {children}
        {description && <span className="sr-only">: {description}</span>}
      </Button>
      {state.message && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
