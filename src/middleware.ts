import { NextResponse, type NextRequest } from "next/server";
import { adminReturnPath, isAdminHost, isSuperAdmin } from "./lib/host";
import { referenceHeaders } from "./lib/reference-headers";
import { referenceAccess } from "./lib/reference-access";
import {
  isReferencePagePath, WORKSPACE_HOME, workspaceLoginPath, workspaceReturnParam,
} from "./lib/return-path";
import {
  createWorkspaceSessionResolver,
  isWorkspaceAuthEntry,
} from "./lib/server-workspace-session";

const coreUrl = (process.env.API_INTERNAL_URL || "http://api:8000").replace(/\/+$/, "");
const SESSION_COOKIE = "repohive_session";

const CANONICAL_PLATFORM_ORIGIN = (
  process.env.NEXT_PUBLIC_PLATFORM_URL ||
  process.env.PLATFORM_URL ||
  "https://platform.repohive.stashdev.com"
).replace(/\/+$/, "");

function isAllowedHost(host: string | null): host is string {
  if (!host) return false;
  const cleaned = host.trim().toLowerCase();
  if (!/^[a-z0-9.-]+(?::\d+)?$/.test(cleaned)) return false;
  const hostname = cleaned.split(":", 1)[0];
  if (hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".fixture")) return true;
  if (hostname === "platform.repohive.stashdev.com" || hostname === "admin.repohive.stashdev.com") {
    return true;
  }
  try {
    const canonicalHost = new URL(CANONICAL_PLATFORM_ORIGIN).hostname.toLowerCase();
    if (hostname === canonicalHost) return true;
    const base = canonicalHost.replace(/^platform\./, "");
    if (hostname === `admin.${base}`) return true;
  } catch {
    // ignore malformed env
  }
  return false;
}

function redirectTo(request: NextRequest, path: string) {
  // RH-13: Validate Host against explicit allowlist before building redirect origin.
  const rawHost = request.headers.get("host");
  const scheme =
    request.headers.get("x-forwarded-proto") === "https" ? "https:" : request.nextUrl.protocol;
  const origin = isAllowedHost(rawHost) ? `${scheme}//${rawHost}` : CANONICAL_PLATFORM_ORIGIN;
  return NextResponse.redirect(new URL(path, origin));
}

function referenceRedirect(path: string, origin: URL) {
  // The adapter parses Location as a URL before it can normalize it. Use
  // only the configured, verified Platform origin, not request headers.
  const target = new URL(path, origin);
  if (target.origin !== origin.origin) return new NextResponse(null, { status: 404, headers: referenceHeaders });
  return NextResponse.redirect(target, { status: 307, headers: referenceHeaders });
}

function isDocumentRequest(request: NextRequest) {
  return request.method === "GET" || request.method === "HEAD";
}

function isProtectedWorkspacePath(path: string) {
  // /setup is the public alias rewritten to /dashboard/setup.
  return path === "/setup" || path === WORKSPACE_HOME || path.startsWith(WORKSPACE_HOME + "/");
}

function workspaceEntryDestination(params: URLSearchParams): string {
  // Plain visits land on the dashboard. A requested return is honored only
  // when it validates as a workspace (or reference) path.
  if (!params.has("r") && !params.has("next")) return WORKSPACE_HOME;
  return workspaceReturnParam(params);
}

type AdminSession = "anonymous" | "admin" | "member" | "unavailable";

async function adminSession(request: NextRequest): Promise<AdminSession> {
  const cookies = request.cookies.getAll(SESSION_COOKIE);
  if (cookies.length === 0 || !cookies[0].value) return "anonymous";
  // Ambiguous duplicate cookies are never treated as a session.
  if (cookies.length !== 1) return "anonymous";
  const options = {
    headers: { Cookie: `${SESSION_COOKIE}=${encodeURIComponent(cookies[0].value)}` },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(2000),
  } as const;
  try {
    const me = await fetch(`${coreUrl}/api/v1/auth/me`, options);
    if (me.status === 401) return "anonymous";
    if (!me.ok) return me.status === 403 ? "anonymous" : "unavailable";
    return isSuperAdmin(await me.json()) ? "admin" : "member";
  } catch {
    return "unavailable";
  }
}

function adminLoginPath(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  return "/login?" + new URLSearchParams({ r: pathname + search });
}

function adminNotFound() {
  const response = new NextResponse(null, { status: 404 });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

function isLegacyAdminPath(path: string) {
  return path === "/admin" || path.startsWith("/admin/");
}

async function adminPage(request: NextRequest, path: string) {
  if (path === "/signup") return redirectTo(request, "/login");
  const session = await adminSession(request);
  if (session === "unavailable") {
    return new NextResponse("Unable to verify the operator session. Please retry.", { status: 503 });
  }
  if (session === "member") {
    // A valid workspace member can be denied on this host. Never revoke
    // the shared session or redirect the denial page back to itself.
    // Send /login to ?error=forbidden so the denial is visible without a
    // client /auth/me probe (that probe logs a 401 for anonymous visitors).
    if (path === "/login" && request.nextUrl.searchParams.get("error") === "forbidden") {
      return NextResponse.next({ status: 403 });
    }
    return redirectTo(request, "/login?error=forbidden");
  }
  if (session === "admin" && path === "/login" && isDocumentRequest(request) &&
      request.nextUrl.searchParams.get("error") !== "forbidden") {
    return redirectTo(request, adminReturnPath(request.nextUrl.searchParams));
  }
  if (session === "anonymous" && path !== "/login" && isDocumentRequest(request)) {
    // Server-side redirect before any operator markup is rendered.
    return redirectTo(request, adminLoginPath(request));
  }
  if (path === "/login") {
    const denied = request.nextUrl.searchParams.get("error") === "forbidden";
    return NextResponse.next(denied ? { status: 403 } : undefined);
  }
  // Serve the console at root paths: / -> /admin and /<section> ->
  // /admin/<section>. That internal rewrite is a host-conditioned
  // next.config rewrite, because a middleware rewrite emits an absolute URL
  // whose scheme follows x-forwarded-proto and the standalone server then
  // treats it as an external proxy target behind a TLS-terminating proxy.
  return NextResponse.next();
}

export async function middleware(request: NextRequest) {
  const adminHost = isAdminHost(request.headers.get("host"));
  const path = request.nextUrl.pathname;
  const isReference = path === "/reference" || path.startsWith("/reference/");
  const resolveSession = createWorkspaceSessionResolver(request.headers.get("cookie"), coreUrl);
  let response: NextResponse;
  const loginReturns = path === "/login" ? request.nextUrl.searchParams.getAll("r") : [];
  const referenceReturn = loginReturns.length === 1 && isReferencePagePath(loginReturns[0]) ? loginReturns[0] : "";
  if (!adminHost && referenceReturn) {
    const access = await referenceAccess(request.headers, "page", resolveSession);
    if (access.kind === "verified") {
      return referenceRedirect(referenceReturn, access.origin);
    }
  }
  if (!adminHost && isReferencePagePath(path)) {
    // Emit an ordinary server redirect before rendering/streaming. The page
    // also verifies a real session before returning protected content.
    const access = await referenceAccess(request.headers, "page", resolveSession);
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
    if (isLegacyAdminPath(path)) {
      // The operator console lives only on the admin.* host, at root paths.
      // /admin is not served on any host: answer with a clean 404.
      response = adminNotFound();
    } else if (isWorkspaceAuthEntry(request.method, path)) {
      // A verified cookie session leaves the sign-in forms before they render.
      // Missing, expired, revoked or unverifiable sessions keep the form, so an
      // expired cookie can never bounce between /login and /dashboard.
      const verified = await resolveSession("entry") === "verified";
      response = verified
        ? redirectTo(request, workspaceEntryDestination(request.nextUrl.searchParams))
        : NextResponse.next();
      response.headers.set("Cache-Control", "private, no-store");
    } else if (isProtectedWorkspacePath(path) && isDocumentRequest(request)) {
      // Logged-out visitors are sent to sign-in on the server, before any
      // protected markup streams. The client guard remains a fallback.
      const session = await resolveSession("entry");
      response = session === "anonymous" || session === "revoked"
        ? redirectTo(request, workspaceLoginPath(path + request.nextUrl.search))
        : NextResponse.next();
      response.headers.set("Cache-Control", "private, no-store");
    } else {
      if (!isReference) return NextResponse.next();
      response = NextResponse.next();
    }
  } else if (path.startsWith("/api/")) {
    // An external next.config rewrite drops middleware response headers.
    response = NextResponse.rewrite(new URL(coreUrl + path + request.nextUrl.search));
  } else if (isLegacyAdminPath(path)) {
    // The console is served at root paths on this host. Old /admin/* URLs are
    // not redirected; they answer with a clean 404.
    response = adminNotFound();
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
