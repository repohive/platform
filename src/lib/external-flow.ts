// Helpers for external redirect flows (GitHub App install, Stripe Checkout, Billing Portal)
// that open in a new tab while the original dashboard tab waits and refreshes on return.

const CHANNEL_NAME = "repohive-external-flow";
const STORAGE_KEY = "repohive:external-flow-done";

export type ExternalFlowKind = "github-install" | "stripe-checkout" | "stripe-portal";

export function openExternalFlowTab(url: string): boolean {
  if (typeof window === "undefined") return false;
  const popup = window.open(url, "_blank", "noopener");
  return Boolean(popup);
}

export function notifyExternalFlowComplete(kind: ExternalFlowKind, detail?: string): void {
  if (typeof window === "undefined") return;
  const payload = { kind, detail: detail ?? "", at: Date.now() };
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts.
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

export function subscribeExternalFlowComplete(
  onComplete: (payload: { kind: ExternalFlowKind; detail?: string; at: number }) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  let ch: BroadcastChannel | null = null;
  try {
    if ("BroadcastChannel" in window) {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = (event) => {
        if (event.data && typeof event.data === "object" && event.data.kind) {
          onComplete(event.data);
        }
      };
    }
  } catch {
    ch = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      if (parsed && parsed.kind) onComplete(parsed);
    } catch {
      // Ignore malformed storage payload.
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    window.removeEventListener("storage", onStorage);
    try {
      ch?.close();
    } catch {
      // Ignore close error.
    }
  };
}
