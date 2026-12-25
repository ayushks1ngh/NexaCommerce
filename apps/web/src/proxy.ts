import { NextResponse, type NextRequest } from "next/server";
import { checkAccess } from "@/lib/auth/access";
import { auth0 } from "@/lib/auth/auth0";
import { toUser } from "@/lib/auth/user";
import { servicesConfig } from "@/lib/services/config";

// Serves /auth/login, /auth/callback and /auth/logout, extends active sessions,
// and turns away visitors who may not see a page before it starts rendering.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const response = auth0
    ? await auth0.middleware(request)
    : NextResponse.next();
  if (checkAccess(pathname, null) === "allowed") return response;
  // A submitted form. The action checks access itself, and only its redirect
  // works for a form: the browser would repeat ours as a POST to the login.
  if (request.method === "POST") return response;

  const session = await auth0?.getSession(request);
  let access = checkAccess(pathname, session ? toUser(session.user) : null);
  if (access === "allowed" && auth0 && servicesConfig().audience) {
    // Renew the access token here if needed: a page can't store the new one, and
    // with rotating refresh tokens a lost one ends the session.
    try {
      await auth0.getAccessToken(request, response);
    } catch {
      access = "sign-in"; // revoked, or a session from before there was a token
    }
  }
  if (access === "allowed") return response;

  const url = request.nextUrl.clone();
  url.search = "";
  if (access === "forbidden") {
    url.pathname = "/forbidden";
    return NextResponse.rewrite(url);
  }
  if (auth0) {
    url.pathname = "/auth/login";
    url.searchParams.set("returnTo", pathname + search);
  } else {
    url.pathname = "/sign-in-error";
  }
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};
