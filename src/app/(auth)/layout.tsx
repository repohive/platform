import { headers } from "next/headers";
import { isAdminHost } from "@/lib/host";
import { AuthStage } from "./AuthStage";

/**
 * Shared shell for /login, /signup, /forgot-password, and /reset-password. Route groups do not change URLs, and
 * this layout stays mounted across client navigation between these pages,
 * which lets the banner and form panels glide between halves without a flash.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const adminHost = isAdminHost((await headers()).get("host"));
  return <AuthStage adminHost={adminHost}>{children}</AuthStage>;
}
