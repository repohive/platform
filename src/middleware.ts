import { NextResponse, type NextRequest } from "next/server";
import { isAdminHost, isSuperAdmin } from "./lib/host";
import { referenceHeaders } from "./lib/reference-headers";
import { referenceAccess } from "./lib/reference-access";
import { isReferencePagePath, WORKSPACE_HOME, workspaceLoginPath } from "./lib/return-path";
import {
  isWorkspaceAuthEntry,
  isWorkspaceAuthRecovery,
  isWorkspaceDocumentCandidate,
  verifyCoreWorkspaceSession,
  workspaceOriginForHost,
} from "./lib/server-workspace-session";

const coreUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");

function redirectTo(request: NextRequest, path: string) {
  // nextUrl can contain the internal listener address behind a reverse proxy.
  // The caller has validated Host and supplies only application-owned paths.
  const scheme = request.headers.get("x-forwarded-proto") === "https" ? "https:" : request.nextUrl.protocol;
  const origin = `${scheme}//${request.headers.get("host")}`;
  return NextResponse.redirect(new URL(path, origin));
}

function referenceRedirect(path: string, origin: URL) {
  // The adapter parses Location as a URL before it can normalize it. Use
  // only the configured, verified Platform origin, not request headers.
  const target = new URL(path, origin);
  if (target.origin !== origin.origin) return new NextResponse(null, { status: 404, headers: referenceHeaders });
  return NextResponse.redirect(target, { status: 307, headers: referenceHeaders });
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
  const isReference = path === "/reference" || path.startsWith("/reference/");
  let response: NextResponse;
  const loginReturns = path === "/login" ? request.nextUrl.searchParams.getAll("r") : [];
  const referenceReturn = loginReturns.length === 1 && isReferencePagePath(loginReturns[0]) ? loginReturns[0] : "";
  if (!adminHost && referenceReturn) {
    const access = await referenceAccess(request.headers, "page");
    if (access.kind === "verified") {
      return referenceRedirect(referenceReturn, access.origin);
    }
  }
  if (!adminHost && isReferencePagePath(path)) {
    // Emit an ordinary server redirect before rendering/streaming. The page
    // also verifies a real session before returning protected content.
    const access = await referenceAccess(request.headers, "page");
    if (access.kind === "anonymous") {
      return referenceRedirect(workspaceLoginPath(path), access.origin);
    }
    if (access.kind !== "verified") {
      return new NextResponse(null, { status: access.kind === "unavailable" ? 503 : 404, headers: referenceHeaders });
    }
  }
  if (path.length > 1 && path.endsWith("/")) {
    const url = new URL(request.url);
    url.pathname = path.slice(0, -1);
    response = NextResponse.redirect(url, 308);
  } else if (!adminHost) {
    if (isWorkspaceAuthEntry(request.method, path)) {
      const origin = workspaceOriginForHost(process.env.REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN, request.headers.get("host"));
      if (!origin) return NextResponse.next();
      const requestOrigin = request.headers.get("origin");
      const verified = (!requestOrigin || requestOrigin === origin.origin) &&
        !isWorkspaceAuthRecovery(path, request.nextUrl.searchParams) &&
        isWorkspaceDocumentCandidate(request.headers) &&
        await verifyCoreWorkspaceSession(request.headers.get("cookie"), coreUrl, "entry") === "verified";
      response = verified ? NextResponse.redirect(new URL(WORKSPACE_HOME, origin)) : NextResponse.next();
      response.headers.set("Cache-Control", "private, no-store");
    } else {
      if (!isReference) return NextResponse.next();
      response = NextResponse.next();
    }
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
  if (isReference) {
    for (const [name, value] of Object.entries(referenceHeaders)) response.headers.set(name, value);
  }
  return response;
}

export const config = { matcher: "/:path*" };
