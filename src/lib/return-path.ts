// A return target is a browser-observed workspace path, not an arbitrary URL.
// Validate the decoded path segments but preserve the original query bytes.
export const WORKSPACE_HOME = "/dashboard";
export const REFERENCE_HUB_PATH = "/reference";
export const REFERENCE_UI_PATH = "/reference/uic";
export const REFERENCE_STYLE_PATH = "/reference/style";
export const REFERENCE_PATTERN_PATH = "/reference/pattern";

export function isReferencePagePath(path: string): boolean {
  return path === REFERENCE_HUB_PATH || path === REFERENCE_UI_PATH || path === REFERENCE_STYLE_PATH || path === REFERENCE_PATTERN_PATH;
}

export function workspaceReturnPath(target: string | null | undefined): string {
  if (!target || target.length > 8192 || /[\u0000-\u0020\u007f\\#]/.test(target)
      || /%(?![a-f\d]{2})/i.test(target)) return WORKSPACE_HOME;

  const path = target.split("?", 1)[0];
  // Reference pages have no login-return query state. Never return to bundle files.
  if (isReferencePagePath(path)) return path;
  // Next rewrites this exact public alias to the protected setup wizard.
  if (path === "/setup") return target;
  if (path !== WORKSPACE_HOME && !path.startsWith(WORKSPACE_HOME + "/")) return WORKSPACE_HOME;

  try {
    const segments = path.split("/").slice(2);
    if (segments.some(segment => {
      const decoded = decodeURIComponent(segment);
      return !decoded || decoded === "." || decoded === ".." || /[\u0000-\u0020\u007f\\/%?#]/.test(decoded);
    })) return WORKSPACE_HOME;
  } catch {
    return WORKSPACE_HOME;
  }

  return target;
}

export function workspaceReturnParam(params: Pick<URLSearchParams, "getAll">): string {
  const preferred = params.getAll("r");
  // Preserve existing mobile/bookmarked links, but never use legacy next to
  // replace an invalid, explicitly supplied r.
  const values = preferred.length ? preferred : params.getAll("next");
  return values.length === 1 ? workspaceReturnPath(values[0]) : WORKSPACE_HOME;
}

export function workspaceLoginPath(target: string): string {
  return "/login?" + new URLSearchParams({ r: workspaceReturnPath(target) });
}

export function workspaceOAuthReturnPath(target: string): string {
  const path = workspaceReturnPath(target);
  // Core checks the destination after one percent-decoding pass, including
  // query values. Use the same dashboard fallback instead of bypassing it.
  return /%5c/i.test(path) ? WORKSPACE_HOME : path;
}

// Guard the navigation attempt synchronously, before React paints a busy state.
export function beginWorkspaceAuthAction(action: { current: boolean }, available: boolean): boolean {
  if (!available || action.current) return false;
  action.current = true;
  return true;
}
