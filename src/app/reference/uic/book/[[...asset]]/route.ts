import { referenceAccess } from "@/lib/reference-access";
import { referenceHeaders } from "@/lib/reference-headers";
import { referenceAsset, referenceBundle, STORYBOOK_MOUNT } from "@/lib/reference-bundle";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  ...referenceHeaders,
  Vary: "Cookie, Origin, Sec-Fetch-Site",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

type Context = { params: Promise<{ asset?: string[] }> };

function denied(status: number, extra?: Record<string, string>): Response {
  return new Response(null, { status, headers: { ...headers, ...extra } });
}

async function serve(request: Request, context: Context): Promise<Response> {
  const access = await referenceAccess(request.headers, "asset");
  if (access.kind === "anonymous") return denied(401);
  if (access.kind === "unavailable") return denied(503);
  if (access.kind !== "verified") return denied(404);

  const parts = (await context.params).asset ?? [];
  if (!parts.length || parts.some((p) => p.includes("/"))) return denied(404);
  const path = parts.join("/");
  if (new URL(request.url).pathname !== STORYBOOK_MOUNT + path) return denied(404);
  const bundle = await referenceBundle();
  if (!bundle) return denied(503);
  const result = await referenceAsset(bundle, path);
  if (!result) return denied(404);

  const responses = new Headers(headers);
  responses.set("Content-Type", result.contentType);
  responses.set("Content-Length", String(result.bytes.length));
  if (result.contentType.startsWith("text/html")) {
    const source = new URL(STORYBOOK_MOUNT, access.origin).href;
    responses.set("Content-Security-Policy", [
      "default-src 'none'",
      "script-src " + [source, ...result.scriptHashes].join(" "),
      "style-src " + source + " 'unsafe-inline'",
      "img-src " + source + " data: blob:",
      "font-src " + source + " data:",
      "connect-src " + source,
      "frame-src " + source,
      "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'none'",
    ].join("; "));
  }
  let body: Uint8Array<ArrayBuffer> | null = null;
  if (request.method === "GET") {
    body = new Uint8Array(result.bytes.length);
    body.set(result.bytes);
  }
  return new Response(body, { headers: responses });
}

export const GET = serve;
export const HEAD = serve;

function methodNotAllowed(): Response {
  return denied(405, { Allow: "GET, HEAD" });
}
export const OPTIONS = methodNotAllowed;
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
