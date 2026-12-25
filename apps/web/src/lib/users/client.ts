import "server-only";
import { randomUUID } from "node:crypto";
import { cache } from "react";
import { redirect, unstable_rethrow } from "next/navigation";
import { auth0 } from "@/lib/auth/auth0";
import { userServiceConfig } from "@/lib/auth/config";
import type { Address, AddressInput, FieldErrors, Profile } from "./types";

// The only place that talks to the User Service. It runs on the server with the
// signed-in person's access token, which never reaches the browser. The contract
// is services/user/openapi.json.

const TIMEOUT_MS = 3000;

/** The service said no, for a reason the person can act on. */
export type Refusal = { ok: false; code: string; errors: FieldErrors };
export type Result<T> = { ok: true; data: T } | Refusal;

export const hasUserService = () => userServiceConfig() !== null;

async function call<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: object
): Promise<Result<T>> {
  const requestId = randomUUID();
  const response = await fetch(`${userServiceConfig()!.url}/v1/users/me${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await accessToken(method !== "GET")}`,
      "x-request-id": requestId,
      ...(body && { "content-type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 204) return { ok: true, data: undefined as T };
  if (response.ok) return { ok: true, data: await response.json() };
  if ([403, 404, 409, 422].includes(response.status)) {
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
  throw new Error(`User Service answered ${response.status} (request ${requestId})`);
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
  return token ?? redirect("/auth/login?returnTo=%2Faccount");
}

/** The result, or null when the service can't be reached or fails. */
export async function unlessDown<T>(work: () => Promise<T>): Promise<T | null> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error); // a redirect to sign in is not a failure
    console.error("User Service call failed:", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

const one = (id: string) => `/addresses/${encodeURIComponent(id)}`;

export const getProfile = cache(() => call<Profile>("GET", ""));
export const changeProfile = (changes: { displayName: string | null }) =>
  call<Profile>("PATCH", "", changes);
export const getAddresses = () => call<{ items: Address[] }>("GET", "/addresses");
export const getAddress = cache((id: string) => call<Address>("GET", one(id)));
export const addAddress = (address: AddressInput) =>
  call<Address>("POST", "/addresses", address);
export const changeAddress = (id: string, changes: Partial<AddressInput>) =>
  call<Address>("PATCH", one(id), changes);
export const deleteAddress = (id: string) => call<void>("DELETE", one(id));
