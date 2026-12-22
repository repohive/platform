import "server-only";

type RequestHeaders = Pick<Headers, "get">;
type Access =
  | { kind: "verified" | "anonymous"; origin: URL }
  | { kind: "unavailable" | "hidden" | "foreign" };

const COOKIE = "repohive_session";
const SESSION = /^rs_([a-f0-9]{32})_[A-Za-z0-9_-]{43}$/u;
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu;
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const MAX_CORE_BODY = 1024 * 1024;

function configuredOrigin(): URL | null {
  try {
    const origin = new URL(process.env.REPOHIVE_REFERENCE_ORIGIN ?? "");
    const loopbackHttp = origin.protocol === "http:" && origin.hostname === "127.0.0.1";
    if (origin.protocol !== "https:" && !loopbackHttp) return null;
    if (origin.username || origin.password || origin.href !== origin.origin + "/" ||
        /^admin\./iu.test(origin.hostname)) return null;
    return origin;
  } catch {
    return null;
  }
}

function cookieSession(headers: RequestHeaders): { token: string; tenant: string } | null {
  const value = headers.get("cookie");
  if (!value || value.length > 8192 || /[\r\n,]/u.test(value)) return null;
  let session: { token: string; tenant: string } | null = null;
  for (const part of value.split(";")) {
    const equals = part.indexOf("=");
    if (equals < 0) continue;
    if (part.slice(0, equals).trim() !== COOKIE) continue;
    if (session) return null;
    const token = part.slice(equals + 1).trim();
    const match = SESSION.exec(token);
    if (!match) return null;
    session = { token, tenant: match[1] };
  }
  return session;
}

function plainObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function realId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value) && value !== ZERO_UUID;
}

function coreMeUrl(): URL {
  const url = new URL(process.env.API_INTERNAL_URL || "http://api:8000");
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.href !== url.origin + "/") throw new Error("Invalid configured Core origin.");
  return new URL("/api/v1/auth/me", url);
}

async function readCoreJson(response: Response): Promise<unknown> {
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
      if (size > MAX_CORE_BODY) throw new Error("Core auth response is too large.");
      json += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function referenceAccess(headers: RequestHeaders, kind: "page" | "asset"): Promise<Access> {
  const origin = configuredOrigin();
  if (!origin || headers.get("host")?.toLowerCase() !== origin.host.toLowerCase()) {
    return { kind: "hidden" };
  }

  const requestOrigin = headers.get("origin");
  const site = headers.get("sec-fetch-site");
  if ((requestOrigin && requestOrigin !== origin.origin) ||
      (kind === "asset" && site && site !== "same-origin" && site !== "none")) {
    return { kind: "foreign" };
  }

  const session = cookieSession(headers);
  if (!session) return { kind: "anonymous", origin };

  try {
    // Scope this request to the existing Core-verified user cookie. No inbound
    // bearer, other cookies, caller origin, host or forwarding headers are sent.
    const response = await fetch(coreMeUrl(), {
      method: "GET",
      headers: { Accept: "application/json", Cookie: COOKIE + "=" + session.token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return [401, 403, 404].includes(response.status) ? { kind: "anonymous", origin } : { kind: "unavailable" };
    }
    const data = plainObject(await readCoreJson(response));
    const user = plainObject(data?.user)?.id;
    const tenant = plainObject(data?.tenant)?.id;
    if (!data || data.access_token !== null || !realId(user) || !realId(tenant) ||
        tenant.toLowerCase().replaceAll("-", "") !== session.tenant) {
      return { kind: "anonymous", origin };
    }
    return { kind: "verified", origin };
  } catch {
    return { kind: "unavailable" };
  }
}
