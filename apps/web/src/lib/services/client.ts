import "server-only";
import { randomUUID } from "node:crypto";
import { redirect, unstable_rethrow } from "next/navigation";
import { auth0 } from "@/lib/auth/auth0";
import { apiConfig } from "./config";

// How the web server talks to our API. Access tokens stay on this side; the browser
// never sees one, and never calls the API itself.

// A little longer than the gateway waits, so that it can say what went wrong.
const TIMEOUT_MS = 3000;

/** A message per field name. */
export type FieldErrors = Record<string, string>;

/** The API said no, for a reason the person can act on. */
export type Refusal = { ok: false; code: string; errors: FieldErrors };
export type Result<T> = { ok: true; data: T } | Refusal;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Options = { body?: object; headers?: Record<string, string>; timeoutMs?: number };
/** `inAction`: a form action is asking, so the token may be renewed. Changes always come from one. */
type UserOptions = Options & { inAction?: boolean };

/** Call the API as the signed-in person. `path` starts after /api/v1. */
export async function callAsUser<T>(
  method: Method,
  path: string,
  { inAction = method !== "GET", ...options }: UserOptions = {}
): Promise<Result<T>> {
  const token = await accessToken(inAction);
  return call(method, path, {
    ...options,
    headers: { ...options.headers, authorization: `Bearer ${token}` },
  });
}

/** Call the API as nobody in particular. */
export async function call<T>(
  method: Method,
  path: string,
  { body, headers, timeoutMs = TIMEOUT_MS }: Options = {}
): Promise<Result<T>> {
  const requestId = randomUUID();
  const response = await fetch(`${apiConfig().url}${path}`, {
    method,
    headers: {
      ...headers,
      "x-request-id": requestId,
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 204) return { ok: true, data: undefined as T };
  if (response.ok) return { ok: true, data: await response.json() };
  if ([400, 403, 404, 409, 412, 422].includes(response.status)) {
    const problem: { code: string; errors?: { field: string; message: string }[] } =
      await response.json();
    return {
      ok: false,
      code: problem.code,
      errors: Object.fromEntries((problem.errors ?? []).map((e) => [e.field, e.message])),
    };
  }
  // Also 401. Our token was just issued or renewed, so the settings are wrong;
  // signing in again would only go round in circles.
  throw new Error(`The API answered ${response.status} (request ${requestId})`);
}

/** The result, or null when the API can't be reached or fails. */
export async function unlessDown<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error); // a redirect to sign in is not a failure
    console.error("API call failed:", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

/**
 * Only code that can store cookies may renew the token: the proxy, before a page
 * is rendered, and form actions. A page that renewed it would lose the new
 * refresh token, and the old one no longer works: the person is signed out.
 */
async function accessToken(mayRenew: boolean): Promise<string> {
  let token: string | undefined;
  try {
    token = mayRenew
      ? (await auth0!.getAccessToken()).token
      : (await auth0!.getSession())?.tokenSet.accessToken;
  } catch {
    // Revoked or expired for good. Handled below.
  }
  return token ?? redirect("/auth/login");
}
