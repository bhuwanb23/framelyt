import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Auth route gate (Wave 6): anonymous requests to protected routes are
 * redirected to /login BEFORE the page renders, carrying the attempted
 * path as callbackUrl so the login page can return the user there.
 * Presence-only check at the edge (cookiePrefix matches the API's
 * Better Auth config in apps/api/src/auth/auth.ts): an expired/forged
 * cookie passes here and is caught by the API + page-gate backstops,
 * which redirect the same way. Public routes (/, /login, /share/*,
 * /shared/*) are outside the matcher and stay open.
 */
export function middleware(request: NextRequest): NextResponse {
  const sessionCookie = getSessionCookie(request, { cookiePrefix: "framelyt" });
  if (!sessionCookie) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("callbackUrl", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/workspace", "/workspace/:path*", "/settings"],
};
