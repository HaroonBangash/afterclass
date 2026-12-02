/**
 * Optimistic gate for the signed-in areas. It only checks that a session
 * cookie is present, so people who are signed out are sent to sign in (and
 * back again afterwards) without rendering anything. It is NOT the security
 * boundary: every page and action re-validates the session and permissions
 * on the server (see src/lib/session.ts and the domain services).
 */
import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "ac_session";

export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/app/:path*", "/ops/:path*"],
};
