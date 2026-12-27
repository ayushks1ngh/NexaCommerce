import { timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import { describe, Problem } from "./problem.js";

// Who is calling? Only a token that Auth0 signed for this API can say so
// (ADR-002). Anything the caller writes elsewhere in the request is a claim, not
// proof, which is why no route takes a user ID from a customer.

export type Caller = {
  /** Auth0's `sub`: the identifier that never changes. */
  subject: string;
  permissions: string[];
  /** Only when the token carries it and Auth0 has verified it. */
  email?: string;
};

// Custom claims set by an Auth0 Action (docs/AUTH0_SETUP.md).
const EMAIL_CLAIM = "https://nexacommerce.example/email";

const unauthorized = () =>
  new Problem(401, "UNAUTHENTICATED", "A valid access token is required.");

export function auth0Keys(issuer: string): JWTVerifyGetKey {
  // Cached. An unknown key ID triggers a new download, at most every 30 seconds,
  // so rotated keys work without a restart.
  return createRemoteJWKSet(new URL(".well-known/jwks.json", issuer), { timeoutDuration: 3000 });
}

export function authenticator(options: { issuer: string; audience: string; keys: JWTVerifyGetKey }) {
  return async function authenticate(req: FastifyRequest): Promise<Caller> {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(req.headers.authorization ?? "")?.[1];
    if (!token) throw unauthorized();
    let claims: JWTPayload;
    try {
      ({ payload: claims } = await jwtVerify(token, options.keys, {
        issuer: options.issuer,
        audience: options.audience,
        // Named, so that a token can't pick a weaker algorithm or none.
        algorithms: ["RS256"],
        requiredClaims: ["sub", "exp"],
        clockTolerance: 5,
      }));
    } catch (error) {
      // Not being able to fetch the keys says nothing about the caller. A 401
      // would send every customer to sign in again during an Auth0 outage.
      if (isKeyDownloadFailure(error)) {
        req.log.error({ failure: describe(error) }, "signing keys unavailable");
        throw new Problem(503, "IDENTITY_UNAVAILABLE", "Sign-in can't be checked right now.");
      }
      req.log.info({ reason: (error as { code?: string }).code }, "token refused");
      throw unauthorized();
    }
    return toCaller(claims);
  };
}

function isKeyDownloadFailure(error: unknown): boolean {
  if (error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) return true;
  // jose reports a failed download as the plain base error, or passes on fetch's.
  return !(error instanceof errors.JOSEError) || error.code === "ERR_JOSE_GENERIC";
}

function toCaller(claims: JWTPayload): Caller {
  const { permissions, [EMAIL_CLAIM]: email } = claims;
  if (!claims.sub || claims.sub.length > 255) throw unauthorized();
  // A program's own token has no person behind it, so it gets no profile.
  if (claims.gty === "client-credentials") {
    throw new Problem(403, "NOT_A_PERSON", "This API is for signed-in people.");
  }
  return {
    subject: claims.sub,
    permissions: Array.isArray(permissions) ? permissions.filter((p) => typeof p === "string") : [],
    ...(typeof email === "string" && email.length <= 320 && { email }),
  };
}

export function requirePermission(caller: Caller, permission: string) {
  if (!caller.permissions.includes(permission)) {
    throw new Problem(403, "MISSING_PERMISSION", `This needs the permission ${permission}.`);
  }
}

// Some requests come from another service and not from a person, also when nobody is
// signed in. Those routes are under /internal/ and need a key both services know.

export const asService = (key: string) => `ServiceKey ${key}`;

export function requireService(req: FastifyRequest, key: string | undefined) {
  const [given, expected] = [req.headers.authorization ?? "", asService(key ?? "")].map((s) => Buffer.from(s)) as [Buffer, Buffer];
  // Takes the same time however much of it is right.
  if (!key || given.length !== expected.length || !timingSafeEqual(given, expected)) throw unauthorized();
}
