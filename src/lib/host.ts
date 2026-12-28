// Accept a hostname or a request Host header (which may include a development port).
export function isAdminHost(host: string | null): boolean {
  return /^admin\.[a-z0-9.-]+(?::\d+)?$/i.test(host ?? "");
}

export function isSuperAdmin(session: { is_super_admin?: boolean; is_admin?: boolean }): boolean {
  // The current core contract calls its super-admin allowlist decision is_admin.
  return (session.is_super_admin ?? session.is_admin) === true;
}

/**
 * Operator console URL for the workspace sidebar. /admin is not served on
 * workspace hosts, so link to the dedicated admin.* host instead.
 */
export function adminConsoleUrl(location: { protocol: string; hostname: string; port: string }): string {
  const { protocol, hostname, port } = location;
  if (isAdminHost(hostname)) return "/admin";
  const base = hostname.replace(/^platform\./i, "");
  const host = isAdminHost(base) ? base : "admin." + base;
  return `${protocol}//${host}${port ? ":" + port : ""}/admin`;
}
