export type HapticKind =
  | "light"
  | "medium"
  | "heavy"
  | "success"
  | "warning"
  | "error"
  | "selection";

export type PushRegistrationStatus = "granted" | "denied" | "unconfigured";

export interface PushTokenEventDetail {
  type?: string;
  status: PushRegistrationStatus;
  token?: string;
  platform: "ios" | "android";
  reason?: string;
}

export type ShareOutcome = "native" | "web-share" | "copied" | "unsupported";

interface ReactNativeWebViewBridge {
  postMessage: (message: string) => void;
}

declare global {
  interface Window {
    ReactNativeWebView?: ReactNativeWebViewBridge;
  }
}

export function isMobileApp(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.ReactNativeWebView) ||
    document.documentElement.dataset.repohiveMobile === "1"
  );
}

function postNativeMessage(payload: Record<string, unknown>): boolean {
  if (typeof window === "undefined" || !window.ReactNativeWebView) return false;
  try {
    window.ReactNativeWebView.postMessage(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function signalMobileReady(): void {
  postNativeMessage({ type: "READY" });
}

export function triggerHaptic(style: HapticKind = "light"): void {
  if (!isMobileApp()) return;
  postNativeMessage({ type: "HAPTIC", style });
}

export async function shareItem(input: {
  title?: string;
  text?: string;
  url?: string;
}): Promise<ShareOutcome> {
  if (typeof window === "undefined") return "unsupported";

  if (isMobileApp()) {
    triggerHaptic("light");
    const sent = postNativeMessage({
      type: "SHARE",
      title: input.title,
      message: input.text,
      url: input.url,
    });
    if (sent) return "native";
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: input.title,
        text: input.text,
        url: input.url,
      });
      return "web-share";
    } catch {
      // Fall through to clipboard copy if user or browser rejects navigator.share
    }
  }

  const fallback = input.url || input.text || input.title;
  if (
    fallback &&
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(fallback);
      return "copied";
    } catch {
      return "unsupported";
    }
  }

  return "unsupported";
}

export function openExternalUrl(url: string): void {
  if (typeof window === "undefined") return;
  if (isMobileApp() && postNativeMessage({ type: "OPEN_EXTERNAL", url })) {
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function requestPushRegistration(): boolean {
  if (!isMobileApp()) return false;
  triggerHaptic("selection");
  return postNativeMessage({ type: "PUSH_REGISTER_REQUEST" });
}

export function requestLocalTestNotification(options?: {
  title?: string;
  body?: string;
  route?: string;
}): boolean {
  if (!isMobileApp()) return false;
  triggerHaptic("light");
  return postNativeMessage({
    type: "LOCAL_NOTIFICATION_TEST",
    ...options,
  });
}

export function subscribePushTokenEvents(
  handler: (detail: PushTokenEventDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<PushTokenEventDetail>).detail;
    if (detail && typeof detail.status === "string") {
      handler(detail);
    }
  };
  window.addEventListener("repohive:push-token", listener);
  return () => window.removeEventListener("repohive:push-token", listener);
}
