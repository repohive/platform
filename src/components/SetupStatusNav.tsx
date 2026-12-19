"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  fetchSetupStatus,
  SETUP_UPDATED_EVENT,
  type SetupItemDTO,
  type SetupStatusDTO,
} from "@/lib/api";
import { triggerHaptic } from "@/lib/mobile-bridge";

function deriveFallbackItems(status: SetupStatusDTO): SetupItemDTO[] {
  return [
    {
      key: "github_app",
      label: "GitHub App",
      configured: status.github_connected,
      detail: status.github_connected
        ? status.github_app_slug
          ? "Connected (" + status.github_app_slug + ")"
          : "Connected"
        : "Not configured",
      href: "/dashboard/settings?tab=github",
    },
    {
      key: "llm_provider",
      label: "LLM Provider",
      configured: status.llm_configured,
      detail: status.llm_configured ? status.llm_mode.toUpperCase() : "Not configured",
      href: "/dashboard/settings?tab=llm",
    },
    {
      key: "repositories",
      label: "Repositories",
      configured: status.repos_activated > 0,
      detail:
        status.repos_activated > 0
          ? status.repos_activated + " active"
          : "Not configured",
      href: "/dashboard/repos",
    },
  ];
}

export function SetupStatusNav() {
  const pathname = usePathname();
  const [status, setStatus] = useState<SetupStatusDTO | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await fetchSetupStatus();
      setStatus(data);
    } catch {
      // Keep last known state if request fails transiently
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus, pathname]);

  useEffect(() => {
    const onUpdate = () => {
      void loadStatus();
    };
    window.addEventListener(SETUP_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(SETUP_UPDATED_EVENT, onUpdate);
  }, [loadStatus]);

  if (!status) {
    return null;
  }

  const items = status.items && status.items.length > 0 ? status.items : deriveFallbackItems(status);
  const doneCount = items.filter((item) => item.configured).length;
  const allDone = doneCount === items.length;

  return (
    <section
      aria-label="Workspace setup status"
      className="px-3 py-3 border-t border-[#ddd8cc] bg-[#e9e5db]/60"
    >
      <div className="flex items-center justify-between gap-2 px-1 mb-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[#52514c]">
          Setup
        </span>
        <span
          className={
            "text-[10px] font-mono px-1.5 py-0.5 rounded border " +
            (allDone
              ? "bg-emerald-600/10 text-emerald-700 border-emerald-600/30"
              : "bg-[#c23e1b]/10 text-[#8a260c] border-[#c23e1b]/30")
          }
        >
          {allDone ? "All set" : doneCount + "/" + items.length}
        </span>
      </div>

      <ul className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-x-visible">
        {items.map((item) => (
          <li key={item.key} className="shrink-0 lg:shrink">
            <Link
              href={item.href}
              onClick={() => triggerHaptic("selection")}
              title={item.label + ": " + item.detail}
              className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-transparent hover:border-[#d5cfc1] hover:bg-[#f7f5f0] transition-colors text-xs"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-label={item.configured ? "Configured" : "Not configured"}
                  className={
                    "h-2 w-2 rounded-full shrink-0 " +
                    (item.configured
                      ? "bg-emerald-600 ring-2 ring-emerald-600/20"
                      : "bg-[#c23e1b] ring-2 ring-[#c23e1b]/20")
                  }
                />
                <span className="font-medium text-[#141413] truncate">{item.label}</span>
              </span>
              <span className="hidden lg:flex items-center gap-1 text-[11px] text-[#52514c] shrink-0">
                <span className="truncate max-w-[78px]">
                  {item.configured ? "Ready" : "Set up"}
                </span>
                <ChevronRight className="h-3 w-3 text-[#7a7870] group-hover:text-[#141413] transition-colors" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
