import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminHost } from "@/lib/host";
import { referenceAccess } from "@/lib/reference-access";
import { isReferencePagePath } from "@/lib/return-path";
import LoginScreen from "./LoginScreen";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const incoming = await headers();
  const adminHost = isAdminHost(incoming.get("host"));
  const returnTo = (await searchParams).r;
  let referenceReauth = false;
  if (!adminHost && typeof returnTo === "string" && isReferencePagePath(returnTo)) {
    const access = await referenceAccess(incoming, "page");
    if (access.kind === "verified") redirect(returnTo);
    // A legacy browser bearer is not enough for reference pages; permit a
    // normal sign-in to establish the existing Core cookie for this return only.
    referenceReauth = access.kind === "anonymous";
  }
  return <LoginScreen adminHost={adminHost} referenceReauth={referenceReauth} />;
}
