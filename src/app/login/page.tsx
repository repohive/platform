import { headers } from "next/headers";
import { isAdminHost } from "@/lib/host";
import LoginScreen from "./LoginScreen";

export default async function LoginPage() {
  const host = (await headers()).get("host");
  return <LoginScreen adminHost={isAdminHost(host)} />;
}
