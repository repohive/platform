"use client";

import { useEffect } from "react";
import { registerMobilePushToken } from "@/lib/api";
import {
  signalMobileReady,
  subscribePushTokenEvents,
  triggerHaptic,
} from "@/lib/mobile-bridge";

/**
 * Mounted once in the root layout.
 * - Posts READY to dismiss the native splash overlay on first hydration.
 * - Automatically persists Expo push tokens delivered via repohive:push-token.
 */
export function MobileBridgeInit() {
  useEffect(() => {
    signalMobileReady();

    return subscribePushTokenEvents((detail) => {
      if (detail.status === "granted" && detail.token) {
        void registerMobilePushToken({
          token: detail.token,
          platform: detail.platform,
        })
          .then(() => triggerHaptic("success"))
          .catch(() => undefined);
      }
    });
  }, []);

  return null;
}
