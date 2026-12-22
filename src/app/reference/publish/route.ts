import { referenceHeaders } from "@/lib/reference-headers";

export const runtime = "nodejs";
const origin = "https://platform.repohive.stashdev.com";
const reject = (status: number) => new Response(null, { status, headers: referenceHeaders });

// The isolated publisher authenticates a main-branch GitHub workflow. Never
// pass browser credentials to it or forward publication requests to Core.
export async function POST(req: Request) {
  if (process.env.REPOHIVE_REFERENCE_ORIGIN !== origin ||
      process.env.REPOHIVE_REFERENCE_RELEASES !== "/srv/reference" ||
      req.headers.get("host") !== new URL(origin).host) return reject(404);
  const authorization = req.headers.get("authorization") ?? "";
  const digest = req.headers.get("x-release-digest") ?? "";
  const size = Number(req.headers.get("content-length"));
  if (req.headers.has("cookie") || req.headers.has("origin") ||
      !/^Bearer [A-Za-z0-9_.-]{1,12000}$/.test(authorization) ||
      !/^[a-f0-9]{64}$/.test(digest)) return reject(403);
  if (!req.body || !Number.isSafeInteger(size) || size < 1 || size > 16 * 1024**2) return reject(413);
  try {
    const init: RequestInit & { duplex: "half" } = {
      method: "POST", redirect: "error", cache: "no-store",
      headers: { authorization, "x-release-digest": digest, "content-length": String(size) },
      body: req.body, duplex: "half", signal: AbortSignal.timeout(45000),
    };
    const result = await fetch("http://reference-publisher:8018/publish", init);
    if (!result.ok) return reject(result.status);
    return Response.json(await result.json(), { headers: referenceHeaders });
  } catch {
    return reject(503);
  }
}
