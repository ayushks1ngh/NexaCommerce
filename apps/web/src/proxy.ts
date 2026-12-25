import { NextResponse, type NextRequest } from "next/server";
import { checkAccess } from "@/lib/auth/access";
import { auth0 } from "@/lib/auth/auth0";
import { toUser } from "@/lib/auth/user";

// Serves /auth/login, /auth/callback and /auth/logout, extends active sessions,
// and turns away visitors who may not see a page before it starts rendering.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const response = auth0
    ? await auth0.middleware(request)
    : NextResponse.next();
  if (checkAccess(pathname, null) === "allowed") return response;

  const session = await auth0?.getSession(request);
  const access = checkAccess(pathname, session ? toUser(session.user) : null);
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
