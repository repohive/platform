import "server-only";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { referenceAccess } from "./reference-access";
import { workspaceLoginPath } from "./return-path";

export async function requireReferencePage(path: string): Promise<void> {
  const access = await referenceAccess(await headers(), "page");
  if (access.kind === "anonymous") redirect(workspaceLoginPath(path));
  if (access.kind !== "verified") notFound();
}
