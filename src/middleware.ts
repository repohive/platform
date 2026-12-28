import { NextResponse, type NextRequest } from "next/server";
import { isAdminHost, isSuperAdmin } from "./lib/host";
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

function adminReturnPath(params: URLSearchParams): string {
  const values = params.getAll("r");
  if (values.length !== 1) return "/admin";
  const target = values[0];
  const path = target.split("?", 1)[0];
  if (!target || target.length > 8192 || /[\u0000-\u0020\u007f\\#]/.test(target)) return "/admin";
  if (path !== "/admin" && !path.startsWith("/admin/")) return "/admin";
  if (path.includes("//") || path.split("/").some(part => part === "." || part === "..")) return "/admin";
  return target;
}

async function adminPage(request: NextRequest, path: string) {
  if (path !== "/login" && path !== "/admin" && !path.startsWith("/admin/")) {
    return redirectTo(request, path === "/signup" ? "/login" : "/admin");
  }
  const session = await adminSession(request);
  if (session === "unavailable") {
    return new NextResponse("Unable to verify the operator session. Please retry.", { status: 503 });
  }
  if (session === "member") {
    // A valid workspace member can be denied on this host. Never revoke
    // the shared session or redirect the denial page back to itself.
    if (path === "/login") return NextResponse.next({ status: 403 });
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

  const denied = path === "/login" && request.nextUrl.searchParams.get("error") === "forbidden";
  return NextResponse.next(denied ? { status: 403 } : undefined);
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
    if (path === "/admin" || path.startsWith("/admin/")) {
      // The operator console lives only on the admin.* host. On workspace hosts
      // the /admin fallback is gone: answer with a clean 404.
      response = new NextResponse(null, { status: 404 });
      response.headers.set("Cache-Control", "private, no-store");
      response.headers.set("X-Robots-Tag", "noindex, nofollow");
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
