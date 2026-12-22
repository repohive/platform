// Server-side navigation only; Core remains the downstream session authority.
const COOKIE_NAME = "repohive_session";
const CORE_SESSION = /^rs_[a-f0-9]{32}_[A-Za-z0-9_-]{43}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const NO_USER = "00000000-0000-0000-0000-000000000000";
const MAX_RESPONSE_BYTES = 64 * 1024;
const SESSION_TIMEOUT_MS = 1500;

export function isWorkspaceAuthEntry(method: string, path: string): boolean {
  return (method === "GET" || method === "HEAD") && (path === "/login" || path === "/signup");
}

export function isWorkspaceLoginRecovery(path: string, query: Pick<URLSearchParams, "has">): boolean {
  // Presence matters, even if the values are empty or malformed. A browser
  // credential can disagree with its cookie; do not bounce its recovery form.
  return path === "/login" && (query.has("r") || query.has("next") || query.has("error"));
}

export function isWorkspaceDocumentCandidate(headers: Pick<Headers, "get" | "has">): boolean {
  // Normal browser document navigation advertises navigate/document. Keep
  // unmarked requests eligible for direct HTTP clients and health checks.
  const mode = headers.get("sec-fetch-mode");
  const destination = headers.get("sec-fetch-dest");
  if ((mode && mode !== "navigate") || (destination && destination !== "document")) return false;
  if (["rsc", "next-router-prefetch", "next-router-segment-prefetch", "x-nextjs-data"]
    .some(header => headers.has(header))) return false;
  return !/\b(?:prefetch|prerender)\b/i.test(
    (headers.get("purpose") ?? "") + " " + (headers.get("sec-purpose") ?? ""),
  );
}

function cookieToken(header: string | null): string | null {
  const matches: string[] = [];
  for (const field of (header ?? "").split(";")) {
    const separator = field.indexOf("=");
    if (separator < 0 || field.slice(0, separator).trim() !== COOKIE_NAME) continue;
    matches.push(field.slice(separator + 1).trim());
  }
  return matches.length === 1 && CORE_SESSION.test(matches[0]) ? matches[0] : null;
}

export async function hasVerifiedWorkspaceSession(
  cookieHeader: string | null,
  coreOrigin: string,
  fetchSession: typeof fetch = fetch,
): Promise<boolean> {
  const token = cookieToken(cookieHeader);
  if (!token) return false;

  try {
    const response = await fetchSession(`${coreOrigin}/api/v1/auth/me`, {
      headers: { Cookie: `${COOKIE_NAME}=${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(SESSION_TIMEOUT_MS),
    });
    if (response.status !== 200 || !response.body
        || response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      void response.body?.cancel().catch(() => {});
      return false;
    }

    const reader = response.body.getReader();
    try {
      const decoder = new TextDecoder("utf-8", { fatal: true });
      let bytes = 0;
      let text = "";
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        bytes += part.value.byteLength;
        if (bytes > MAX_RESPONSE_BYTES) return false;
        text += decoder.decode(part.value, { stream: true });
      }
      const value = JSON.parse(text + decoder.decode());
      // Dev/service profiles have an all-zero user ID. Require a real user
      // even when Core's development auth can answer /me.
      const id = value?.user?.id;
      const tenant = value?.tenant?.id;
      return typeof id === "string" && UUID.test(id) && id !== NO_USER
        && typeof tenant === "string" && UUID.test(tenant);
    } finally {
      void reader.cancel().catch(() => {});
    }
  } catch {
    // Do not classify an unknown session as signed out. Let the original
    // form and browser session bootstrap handle the fallback.
    return false;
  }
}
