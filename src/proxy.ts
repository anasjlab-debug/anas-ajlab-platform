import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/**
 * Session refresh + a convenience redirect for signed-out visitors.
 * This is NOT the security boundary: every Studio page and action re-checks
 * the administrator role on the server, and the database enforces it with RLS.
 */
export async function proxy(request: NextRequest) {
  const { response, userId } = await updateSession(request);
  const path = request.nextUrl.pathname;
  const needsLogin = path.startsWith("/studio") || path.startsWith("/account") || path.startsWith("/notifications");
  if (needsLogin && !userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    url.search = `?next=${encodeURIComponent(path)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|splash/|sw\\.js|offline\\.html|.*\\.(?:svg|png|jpg|jpeg|webp|ico|webmanifest)$).*)"],
};
