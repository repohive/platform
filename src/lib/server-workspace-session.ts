// Server-side only. Core is the sole authority for the existing user cookie.
const COOKIE = "repohive_session";
const SESSION = /^rs_([a-f0-9]{32})_[A-Za-z0-9_-]{43}$/u;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const BOUNDS = {
  entry: { bytes: 64 * 1024, timeout: 1500 },
  reference: { bytes: 1024 * 1024, timeout: 2000 },
} as const;

type SessionKind = "verified" | "anonymous" | "revoked" | "unavailable";

export function isWorkspaceAuthEntry(method: string, path: string): boolean {
  return (method === "GET" || method === "HEAD") && (path === "/login" || path === "/signup");
}

export function isWorkspaceAuthRecovery(path: string, query: Pick<URLSearchParams, "has" | "getAll">): boolean {
  // Presence matters, even if the values are empty or malformed. A browser
  // credential can disagree with its cookie; do not bounce its recovery form.
  return (path === "/login" || path === "/signup") && (query.has("r") || query.has("next") ||
    query.has("error") || query.getAll("redirect").includes("false"));
}

export function isWorkspaceDocumentCandidate(headers: Pick<Headers, "get" | "has">): boolean {
  // Next's request adapter hides Flight headers before middleware runs.
  // Require the browser's top-level document signals; without them use the
  // existing form instead of guessing whether this is a background fetch.
  if (headers.get("sec-fetch-mode") !== "navigate" || headers.get("sec-fetch-dest") !== "document") return false;
  if (["rsc", "next-router-prefetch", "next-router-segment-prefetch", "x-nextjs-data"]
    .some(header => headers.has(header))) return false;
  return !/\b(?:prefetch|prerender)\b/i.test(
    (headers.get("purpose") ?? "") + " " + (headers.get("sec-purpose") ?? ""),
  );
}

export function workspaceOriginForHost(value: string | undefined, host: string | null): URL | null {
  try {
    const origin = new URL(value ?? "");
    const loopbackHttp = origin.protocol === "http:" && origin.hostname === "127.0.0.1";
    if (origin.protocol !== "https:" && !loopbackHttp) return null;
    if (origin.username || origin.password || origin.href !== origin.origin + "/" ||
        /^admin\./iu.test(origin.hostname) || host?.toLowerCase() !== origin.host.toLowerCase()) return null;
    return origin;
  } catch {
    return null;
  }
}

function cookieSessions(value: string | null): { token: string; tenant: string }[] {
  if (!value || value.length > 8192 || /[\r\n,]/u.test(value)) return [];
  const sessions: { token: string; tenant: string }[] = [];
  const seen = new Set<string>();
  for (const part of value.split(";")) {
    const equals = part.indexOf("=");
    if (equals < 0) continue;
    if (part.slice(0, equals).trim() !== COOKIE) continue;
    const token = part.slice(equals + 1).trim();
    const match = SESSION.exec(token);
    if (!match) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    sessions.push({ token, tenant: match[1] });
    if (sessions.length >= 4) break;
  }
  return sessions;
}

function plainObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function realId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value) && value !== ZERO_UUID;
}

function coreSessionUrl(coreOrigin: string): URL {
  const url = new URL(coreOrigin);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.href !== url.origin + "/") throw new Error("Invalid configured Core origin.");
  return new URL("/api/v1/auth/session", url);
}

async function readCoreJson(response: Response, maxBytes: number): Promise<unknown> {
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json" || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error("Non-JSON Core response.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let json = "";
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > maxBytes) throw new Error("Core auth response is too large.");
      json += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

// Construct once per incoming request. Never retain a credential or decision
// in a process-wide cache, including during concurrent requests for one user.
export function createWorkspaceSessionResolver(
  cookieHeader: string | null,
  coreOrigin: string,
  fetchSession: typeof fetch = fetch,
) {
  let pending: Promise<SessionKind> | undefined;
  return (scope: keyof typeof BOUNDS) =>
    pending ??= verifyCoreWorkspaceSession(cookieHeader, coreOrigin, scope, fetchSession);
}

async function verifySingleSession(
  session: { token: string; tenant: string },
  coreOrigin: string,
  scope: keyof typeof BOUNDS,
  fetchSession: typeof fetch,
): Promise<SessionKind> {
  try {
    const bounds = BOUNDS[scope];
    // Send only the one recognized cookie to the configured Core service.
    const url = coreSessionUrl(coreOrigin);
    const init: RequestInit = {
      method: "GET",
      headers: { Accept: "application/json", Cookie: COOKIE + "=" + session.token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(bounds.timeout),
    };
    let response = await fetchSession(url, init);
    // Older self-hosted Core builds have no projection route. Keep the same
    // deadline and origin, and never retry a denial, malformed reply or outage.
    const legacy = response.status === 404;
    if (legacy) {
      await response.body?.cancel().catch(() => {});
      response = await fetchSession(new URL("/api/v1/auth/me", url), init);
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      if (response.status === 401 || response.status === 403) return "revoked";
      return response.status === 404 ? "anonymous" : "unavailable";
    }
    const data = plainObject(await readCoreJson(response, legacy ? bounds.bytes : 1024));
    if (!data || (legacy ? data.access_token !== null : Object.keys(data).length !== 2)) {
      return "anonymous";
    }
    const user = legacy ? plainObject(data.user)?.id : data.user_id;
    const tenant = legacy ? plainObject(data.tenant)?.id : data.tenant_id;
    if (!realId(user) || !realId(tenant) ||
        tenant.toLowerCase().replaceAll("-", "") !== session.tenant) return "anonymous";
    return "verified";
  } catch {
    return "unavailable";
  }
}

export async function verifyCoreWorkspaceSession(
  cookieHeader: string | null,
  coreOrigin: string,
  scope: keyof typeof BOUNDS,
  fetchSession: typeof fetch = fetch,
): Promise<SessionKind> {
  const candidates = cookieSessions(cookieHeader);
  if (candidates.length === 0) return "anonymous";

  // OF-67: If both host-only and parent-domain repohive_session cookies exist,
  // try each unique candidate and prefer the valid session instead of failing closed.
  let sawRevoked = false;
  let sawUnavailable = false;
  for (const session of candidates) {
    const kind = await verifySingleSession(session, coreOrigin, scope, fetchSession);
    if (kind === "verified") return "verified";
    if (kind === "revoked") sawRevoked = true;
    else if (kind === "unavailable") sawUnavailable = true;
  }
  if (sawUnavailable) return "unavailable";
  if (sawRevoked) return "revoked";
  return "anonymous";
}
