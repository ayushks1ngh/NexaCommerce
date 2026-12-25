import { Auth0Client } from "@auth0/nextjs-auth0/server";
import { NextResponse } from "next/server";
import { servicesConfig } from "@/lib/services/config";
import { isAuthConfigured } from "./config";
import { pickClaims } from "./user";

// The Auth0 client, or null when sign-in isn't configured. The SDK runs the
// Authorization Code flow with PKCE, state and nonce, and keeps the session in
// an encrypted, HttpOnly, SameSite=Lax cookie. See ADR-005.

const HOUR = 60 * 60;
const { audience } = servicesConfig();

export const auth0 = isAuthConfigured()
  ? new Auth0Client({
      // With an audience, Auth0 also issues an access token for our services.
      // It is short-lived; offline_access adds the token that renews it.
      authorizationParameters: audience
        ? { scope: "openid profile email offline_access", audience }
        : { scope: "openid profile email" },
      // Renew a little early, so a token can't expire on its way to a service.
      tokenRefreshBuffer: 30,
      session: {
        rolling: true,
        inactivityDuration: 24 * HOUR,
        absoluteDuration: 7 * 24 * HOUR,
      },
      // Tokens stay on the server: no endpoint hands them to browser code, and
      // the ID token isn't put in the logout URL, where history and logs keep it.
      enableAccessTokenEndpoint: false,
      includeIdTokenHintInOIDCLogoutUrl: false,
      async beforeSessionSaved(session) {
        return { ...session, user: pickClaims(session.user) };
      },
      async onCallback(error, context) {
        const base = context.appBaseUrl ?? process.env.APP_BASE_URL!;
        if (error) {
          // The code only: messages can quote what the provider sent.
          console.error("Sign-in failed:", error.code);
          return NextResponse.redirect(new URL("/sign-in-error", base));
        }
        return NextResponse.redirect(new URL(context.returnTo ?? "/", base));
      },
    })
  : null;
