"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  SETUP_UPDATED_EVENT,
  type SetupItemDTO,
  type SetupStatusDTO,
} from "@/lib/api";
import { triggerHaptic } from "@/lib/mobile-bridge";
import { useAuth } from "@/lib/auth";
import { requireWorkspaceViewer, workspaceViewer } from "@/lib/repository-capacity";
import { subscribeWorkspaceResume } from "@/lib/workspace-resume";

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
      detail: status.llm_configured ? "BYOK" : "Not configured",
      href: "/dashboard/settings?tab=llm",
    },
    {
      key: "repositories",
      label: "Repositories",
      configured: status.repos_activated > 0,
      detail:
        status.repos_activated > 0
          ? status.repos_activated + " activated"
          : "Not configured",
      href: "/dashboard/repos",
    },
  ];
}

export function useWorkspaceSetup(initial: SetupStatusDTO | null) {
  const { session } = useAuth();
  const viewer = workspaceViewer(session);
  const scope = viewer?.key;
  const [latest, setLatest] = useState<{ scope: string; status: SetupStatusDTO | null } | null>(null);

  useEffect(() => {
    if (!viewer || !scope) return;
    const owner = viewer;
    const ownerScope = scope;
    let revision = 0;
    async function load() {
      const current = ++revision;
      const result = await requireWorkspaceViewer(owner).catch(() => null);
      if (current === revision) setLatest({ scope: ownerScope, status: result?.onboarding ?? null });
    }
    void load();
    const resume = subscribeWorkspaceResume(() => { void load(); });
    const onForced = () => {
      resume.markRefreshed();
      void load();
    };
    window.addEventListener(SETUP_UPDATED_EVENT, onForced);
    window.addEventListener("storage", onForced);
    return () => {
      revision += 1;
      resume.unsubscribe();
      window.removeEventListener(SETUP_UPDATED_EVENT, onForced);
      window.removeEventListener("storage", onForced);
    };
  }, [scope]);

  return scope ? (latest?.scope === scope ? latest.status : initial) : null;
}

const setupSteps: Record<string, string> = {
  github_app: "github",
  llm_provider: "llm",
  repositories: "repos",
};

export function SetupStatusNav({ status }: { status: SetupStatusDTO | null }) {
  if (!status) {
    return null;
  }

  const items = status.items && status.items.length > 0 ? status.items : deriveFallbackItems(status);
  const doneCount = items.filter((item) => item.configured).length;
  const allDone = doneCount === items.length;

  return (
    <section
      aria-label="Workspace setup status"
      className="px-3 py-3 border-t border-line bg-stone/60"
    >
      <div className="flex items-center justify-between gap-2 px-1 mb-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-muted">
          Setup
        </span>
        <span
          className={
            "text-[10px] font-mono px-1.5 py-0.5 rounded border " +
            (allDone
              ? "bg-ok/10 text-ok border-ok/30"
              : "bg-accent/10 text-accent-deep border-accent/30")
          }
        >
          {doneCount}/{items.length}
        </span>
      </div>

      <ul className="grid gap-1 sm:grid-cols-3 xl:grid-cols-1">
        {items.map((item) => (
          <li key={item.key} className="shrink-0 lg:shrink">
            <Link
              href={!item.configured && setupSteps[item.key] ? `/dashboard/setup?step=${setupSteps[item.key]}` : item.href}
              onClick={() => triggerHaptic("selection")}
              title={item.label + ": " + item.detail}
              className="group flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-transparent hover:border-line hover:bg-paper transition-colors text-xs"
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-label={item.configured ? "Configured" : "Not configured"}
                  className={
                    "h-2 w-2 rounded-full shrink-0 " +
                    (item.configured
                      ? "bg-ok ring-2 ring-ok/20"
                      : "bg-accent ring-2 ring-accent/20")
                  }
                />
                <span className="font-medium text-ink truncate">{item.label}</span>
              </span>
              <span className="flex items-center gap-1 text-[11px] text-muted shrink-0">
                <span className="truncate max-w-[78px]">
                  {item.configured ? "Ready" : "Set up"}
                </span>
                <ChevronRight className="h-3 w-3 text-muted group-hover:text-ink transition-colors" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
