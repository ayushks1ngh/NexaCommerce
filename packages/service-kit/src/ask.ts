import type { FieldError, Problem } from "./problem.js";

// How one service asks another: with a time limit, so that a service that never
// answers doesn't take its callers down with it, and with the request ID, so that
// the logs of both can be matched.

export type Question = {
  requestId: string;
  method?: "GET" | "PUT" | "POST" | "DELETE";
  body?: object;
  /** The caller's own `authorization` header, to act as them, or `asService`. */
  authorization?: string;
  headers?: Record<string, string>;
};
export type Answer = { ok: true; data: unknown } | { ok: false; code: string; errors: FieldError[] };

const TIMEOUT_MS = 2000;

/** An answer, or a refusal (4xx). Everything else is `unavailable`. */
export async function ask(url: string, unavailable: () => Problem, q: Question): Promise<Answer> {
  try {
    const res = await fetch(url, {
      method: q.method ?? "GET",
      headers: { ...q.headers, "x-request-id": q.requestId, ...(q.authorization && { authorization: q.authorization }),
        ...(q.body && { "content-type": "application/json" }) },
      ...(q.body && { body: JSON.stringify(q.body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json()) as { code?: unknown; errors?: FieldError[] };
    if (res.ok) return { ok: true, data };
    if (res.status < 500 && typeof data.code === "string") return { ok: false, code: data.code, errors: data.errors ?? [] };
  } catch {
    // Not reachable, too slow, or not our API. Handled below.
  }
  throw unavailable();
}
