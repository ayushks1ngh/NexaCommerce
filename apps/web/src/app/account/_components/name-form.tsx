"use client";

import { useActionState } from "react";
import { Button } from "@/app/_components/button";
import { Field } from "@/app/_components/field";
import { saveName } from "../actions";

export function NameForm({ name }: { name: string }) {
  const [state, submit, pending] = useActionState(saveName, { name });
  return (
    <form action={submit} className="mt-4 grid gap-4">
      <Field
        label="Display name"
        name="displayName"
        maxLength={100}
        autoComplete="nickname"
        defaultValue={state.name}
        error={state.error}
      />
      <div className="flex items-center gap-4">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving…" : "Save name"}
        </Button>
        <p role="status" className="text-sm text-muted">
          {state.saved && !pending && "Saved"}
        </p>
      </div>
    </form>
  );
}
