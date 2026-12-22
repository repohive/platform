import "server-only";
import { createWorkspaceSessionResolver, workspaceOriginForHost } from "./server-workspace-session";

type RequestHeaders = Pick<Headers, "get">;
type Access =
  | { kind: "verified" | "anonymous"; origin: URL }
  | { kind: "unavailable" | "hidden" | "foreign" };

export async function referenceAccess(
  headers: RequestHeaders,
  kind: "page" | "asset",
  resolveSession = createWorkspaceSessionResolver(
    headers.get("cookie"), process.env.API_INTERNAL_URL || "http://api:8000",
  ),
): Promise<Access> {
  const origin = workspaceOriginForHost(process.env.REPOHIVE_REFERENCE_ORIGIN, headers.get("host"));
  if (!origin) return { kind: "hidden" };

  const requestOrigin = headers.get("origin");
  const site = headers.get("sec-fetch-site");
  if ((requestOrigin && requestOrigin !== origin.origin) ||
      (kind === "asset" && site && site !== "same-origin" && site !== "none")) {
    return { kind: "foreign" };
  }

  const status = await resolveSession("reference");
  if (status === "revoked") return { kind: "anonymous", origin };
  return status === "unavailable" ? { kind: status } : { kind: status, origin };
}
