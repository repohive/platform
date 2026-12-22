import { NextResponse, type NextRequest } from "next/server";
import { isAdminHost, isSuperAdmin } from "./lib/host";
import { WORKSPACE_HOME } from "./lib/return-path";
import {
  hasVerifiedWorkspaceSession,
  isWorkspaceAuthEntry,
  isWorkspaceDocumentCandidate,
  isWorkspaceLoginRecovery,
} from "./lib/server-workspace-session";

const coreUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");

function redirectTo(request: NextRequest, path: string) {
  // nextUrl can contain the internal listener address behind a reverse proxy.
  // The caller has validated Host and supplies only application-owned paths.
  const scheme = request.headers.get("x-forwarded-proto") === "https" ? "https:" : request.nextUrl.protocol;
  const origin = `${scheme}//${request.headers.get("host")}`;
  return NextResponse.redirect(new URL(path, origin));
}

async function adminPage(request: NextRequest, path: string) {
  if (path !== "/login" && path !== "/admin" && !path.startsWith("/admin/")) {
    return redirectTo(request, path === "/signup" ? "/login" : "/admin");
  }

  const cookie = request.cookies.get("repohive_session");
  if (cookie) {
    const headers = { Cookie: `repohive_session=${encodeURIComponent(cookie.value)}` };
    const options = { headers, cache: "no-store", redirect: "error" } as const;
    try {
      const me = await fetch(`${coreUrl}/api/v1/auth/me`, options);
      if (me.ok && !isSuperAdmin(await me.json())) {
        const logout = await fetch(`${coreUrl}/api/v1/auth/logout`, { ...options, method: "POST" });
        if (!logout.ok) throw new Error("Logout unavailable");
        const response = redirectTo(request, "/login?error=forbidden");
        // Core owns the cookie Domain, Path and Secure attributes.
        const expired = logout.headers.get("set-cookie");
        if (expired) response.headers.set("Set-Cookie", expired);
        return response;
      }
      if (!me.ok && me.status !== 401) throw new Error("Session check unavailable");
    } catch {
      return new NextResponse("Unable to verify or close the operator session. Please retry.", { status: 503 });
    }
  }

  const denied = path === "/login" && request.nextUrl.searchParams.get("error") === "forbidden";
  return NextResponse.next(denied ? { status: 403 } : undefined);
}

export async function middleware(request: NextRequest) {
  const adminHost = isAdminHost(request.headers.get("host"));
  const path = request.nextUrl.pathname;
  let response: NextResponse;
  if (path.length > 1 && path.endsWith("/")) {
    const url = new URL(request.url);
    url.pathname = path.slice(0, -1);
    response = NextResponse.redirect(url, 308);
  } else if (!adminHost) {
    if (!isWorkspaceAuthEntry(request.method, path)) return NextResponse.next();
    const recovery = isWorkspaceLoginRecovery(path, request.nextUrl.searchParams);
    const recognized = !recovery && isWorkspaceDocumentCandidate(request.headers)
      && await hasVerifiedWorkspaceSession(request.headers.get("cookie"), coreUrl);
    // The fixed target uses the same origin as Next's incoming request URL.
    // Next's adapter emits a same-origin document redirect as a relative Location.
    const target = new URL(WORKSPACE_HOME, request.nextUrl.href);
    response = recognized ? NextResponse.redirect(target) : NextResponse.next();
    response.headers.set("Cache-Control", "private, no-store");
  } else if (path.startsWith("/api/")) {
    // An external next.config rewrite drops middleware response headers.
    response = NextResponse.rewrite(new URL(coreUrl + path + request.nextUrl.search));
  } else if (path.startsWith("/_next/") || ["/icon.svg", "/apple-icon.png", "/opengraph-image.png", "/favicon.ico"].includes(path)) {
    response = NextResponse.next();
  } else {
    response = await adminPage(request, path);
    response.headers.set("Cache-Control", "private, no-store");
  }

  if (adminHost) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = { matcher: "/:path*" };
