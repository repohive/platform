// Accept a hostname or a request Host header (which may include a development port).
export function isAdminHost(host: string | null): boolean {
  return /^admin\.[a-z0-9.-]+(?::\d+)?$/i.test(host ?? "");
}

export function isSuperAdmin(session: { is_super_admin?: boolean; is_admin?: boolean }): boolean {
  // The current core contract calls its super-admin allowlist decision is_admin.
  return (session.is_super_admin ?? session.is_admin) === true;
}

/**
 * Operator console URL for the workspace sidebar. The console is served at
 * the root of the dedicated admin.* host; /admin is not served on any host.
 */
export function adminConsoleUrl(location: { protocol: string; hostname: string; port: string }): string {
  const { protocol, hostname, port } = location;
  if (isAdminHost(hostname)) return "/";
  const base = hostname.replace(/^platform\./i, "");
  const host = isAdminHost(base) ? base : "admin." + base;
  return `${protocol}//${host}${port ? ":" + port : ""}/`;
}

// Root-level console sections served on the admin.* host.
const ADMIN_SECTIONS = ["/runs", "/tenants", "/contacts", "/audit"];

/**
 * Post-login destination on the admin.* host. Only root-level console paths
 * are honored; legacy /admin paths, sign-in pages and API paths fall back to /.
 */
export function adminReturnPath(params: URLSearchParams): string {
  const values = params.getAll("r");
  if (values.length !== 1) return "/";
  const target = values[0];
  const path = target.split("?", 1)[0];
  if (!target || target.length > 8192 || /[\u0000-\u0020\u007f\\#]/.test(target)) return "/";
  if (!target.startsWith("/") || target.startsWith("//")) return "/";
  if (path.includes("//") || path.split("/").some(part => part === "." || part === "..")) return "/";
  if (path !== "/" && !ADMIN_SECTIONS.some(root => path === root || path.startsWith(root + "/"))) return "/";
  return target;
}
