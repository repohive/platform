"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, Smartphone, Trash2 } from "lucide-react";
import {
  deleteMobilePushToken,
  fetchMobilePushTokens,
  registerMobilePushToken,
  type MobilePushTokenListDTO,
} from "@/lib/api";
import {
  isMobileApp,
  requestLocalTestNotification,
  requestPushRegistration,
  subscribePushTokenEvents,
  triggerHaptic,
} from "@/lib/mobile-bridge";

export function MobileNotificationsCard() {
  const [inMobileApp, setInMobileApp] = useState(false);
  const [list, setList] = useState<MobilePushTokenListDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"ok" | "warn" | "error">("ok");

  const load = useCallback(async () => {
    try {
      setList(await fetchMobilePushTokens());
    } catch {
      // Ignore transient errors if unauthenticated or in demo mode
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setInMobileApp(isMobileApp());
    void load();

    const unsub = subscribePushTokenEvents((detail) => {
      setBusy(false);
      if (detail.status === "granted" && detail.token) {
        void registerMobilePushToken({
          token: detail.token,
          platform: detail.platform,
        })
          .then(() => {
            triggerHaptic("success");
            setStatusTone("ok");
            setStatusMsg("Push notifications enabled for this device.");
            return load();
          })
          .catch((err) => {
            triggerHaptic("error");
            setStatusTone("error");
            setStatusMsg(err instanceof Error ? err.message : "Failed to save push token.");
          });
      } else if (detail.status === "denied") {
        triggerHaptic("warning");
        setStatusTone("warn");
        setStatusMsg(
          detail.reason || "Notification permission was denied in system settings."
        );
      } else {
        triggerHaptic("warning");
        setStatusTone("warn");
        setStatusMsg(
          detail.reason ||
            "Remote push requires an EAS projectId in the mobile build. You can still send a local test notification below."
        );
      }
    });

    return unsub;
  }, [load]);

  function handleEnablePush() {
    setBusy(true);
    setStatusMsg(null);
    const sent = requestPushRegistration();
    if (!sent) {
      setBusy(false);
      setStatusTone("warn");
      setStatusMsg("Open RepoHive in the iOS or Android app to register this device.");
    }
  }

  function handleLocalTest() {
    const sent = requestLocalTestNotification({
      title: "RepoHive Test Alert",
      body: "Tap to jump straight to your Approval Queue.",
      route: "/dashboard/approvals",
    });
    if (sent) {
      setStatusTone("ok");
      setStatusMsg("Local test notification scheduled on this device.");
    }
  }

  async function handleRemove(id: string) {
    triggerHaptic("light");
    try {
      await deleteMobilePushToken({ id });
      await load();
      setStatusTone("ok");
      setStatusMsg("Device unregistered from push notifications.");
    } catch (err) {
      triggerHaptic("error");
      setStatusTone("error");
      setStatusMsg(err instanceof Error ? err.message : "Could not remove device.");
    }
  }

  const enabledCount = list?.enabled_count ?? 0;

  return (
    <div className="rounded-xl border border-[#ddd8cc] bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc] text-[#c23e1b]">
            <BellRing className="h-4 w-4" />
          </div>
          <div>
            <h2 className="font-semibold text-base text-[#141413]">Mobile Push Notifications</h2>
            <p className="text-sm text-[#52514c] mt-0.5">
              Receive instant native alerts for approval requests, failed runs, and kill-switch events.
            </p>
          </div>
        </div>
        <span className="font-mono text-xs px-2.5 py-1 rounded bg-[#efece4] text-[#141413]">
          {loading ? "Checking..." : `${enabledCount} ${enabledCount === 1 ? "device" : "devices"} registered`}
        </span>
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`rounded-lg border px-3.5 py-2.5 text-sm ${
            statusTone === "ok"
              ? "border-[#0f766e]/30 bg-[#0f766e]/10 text-[#0f766e]"
              : statusTone === "warn"
                ? "border-amber-600/30 bg-amber-500/10 text-amber-900"
                : "border-[#c23e1b]/40 bg-[#c23e1b]/10 text-[#8a260c]"
          }`}
        >
          {statusMsg}
        </div>
      )}

      {inMobileApp ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={handleEnablePush}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#c23e1b] text-white text-sm font-medium hover:bg-[#a63315] disabled:opacity-60 transition-colors"
          >
            <Bell className="h-4 w-4" />
            {busy ? "Requesting permission..." : "Enable Push Notifications"}
          </button>
          <button
            type="button"
            onClick={handleLocalTest}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-[#c6bfb0] bg-[#f7f5f0] text-[#141413] text-sm font-medium hover:bg-[#efece4] transition-colors"
          >
            Send Test Notification
          </button>
        </div>
      ) : (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#ddd8cc] bg-[#f7f5f0] px-4 py-3 text-sm text-[#52514c]">
          <Smartphone className="h-4 w-4 mt-0.5 shrink-0 text-[#c23e1b]" />
          <span>
            Native push notifications, haptic feedback, and the system share sheet are available in the{" "}
            <strong className="text-[#141413]">RepoHive iOS &amp; Android app</strong>. Open Settings on your phone to register your device.
          </span>
        </div>
      )}

      {list && list.devices.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[#efece4]">
          <p className="font-mono text-xs uppercase tracking-wider text-[#52514c]">
            Registered Devices
          </p>
          <ul className="space-y-2">
            {list.devices.map((dev) => (
              <li
                key={dev.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#ddd8cc] bg-[#f7f5f0] px-3.5 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] uppercase px-1.5 py-0.5 rounded bg-[#181816] text-[#f7f5f0]">
                      {dev.platform}
                    </span>
                    <span className="font-medium text-[#141413] truncate">
                      {dev.device_name || "RepoHive Mobile Device"}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-[#52514c] truncate mt-0.5">
                    {dev.token_preview}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemove(dev.id)}
                  aria-label="Remove device"
                  className="p-1.5 rounded text-[#52514c] hover:text-[#c23e1b] hover:bg-white transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
