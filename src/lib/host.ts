// Accept a hostname or a request Host header (which may include a development port).
export function isAdminHost(host: string | null): boolean {
  return /^admin\.[a-z0-9.-]+(?::\d+)?$/i.test(host ?? "");
}

export function isSuperAdmin(session: { is_super_admin?: boolean; is_admin?: boolean }): boolean {
  // The current core contract calls its super-admin allowlist decision is_admin.
  return (session.is_super_admin ?? session.is_admin) === true;
}
