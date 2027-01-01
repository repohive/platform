// Background refreshes for dashboard data.
// Only a tab that was actually hidden and becomes visible again counts as
// a return, and those background refreshes are throttled.

export const BACKGROUND_REFRESH_MIN_INTERVAL_MS = 30_000;

export interface ResumeOptions {
  minIntervalMs?: number;
  now?: () => number;
}

export function subscribeWorkspaceResume(
  onResume: () => void,
  options: ResumeOptions = {},
): { unsubscribe: () => void; markRefreshed: () => void } {
  const minIntervalMs = options.minIntervalMs ?? BACKGROUND_REFRESH_MIN_INTERVAL_MS;
  const now = options.now ?? (() => Date.now());
  let hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  let lastRefresh = now();

  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hidden = true;
      return;
    }
    if (document.visibilityState !== "visible" || !hidden) return;
    hidden = false;
    const at = now();
    if (at - lastRefresh < minIntervalMs) return;
    lastRefresh = at;
    onResume();
  };

  document.addEventListener("visibilitychange", onVisibility);
  return {
    unsubscribe: () => document.removeEventListener("visibilitychange", onVisibility),
    markRefreshed: () => { lastRefresh = now(); },
  };
}
