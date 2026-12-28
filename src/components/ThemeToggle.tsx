"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { ThemeToggle as SharedThemeToggle } from "@repohive/ui-components";
import { useEffect, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { revealThemeChange, type ThemeOrigin } from "@/lib/theme-transition";

type ThemePref = "light" | "dark" | "system";

const STORAGE_KEY = "repohive-theme";
const ORDER: ThemePref[] = ["system", "light", "dark"];

function systemPrefersDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && systemPrefersDark());
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.documentElement.setAttribute("data-theme-pref", pref);
}

function readPref(): ThemePref {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {
    // storage unavailable
  }
  return "system";
}

// The storage event only reaches other documents. Keep mounted controls in sync
// here too, including when writing to localStorage fails.
const THEME_CHANGE = "repohive:theme-change";

// Set by the capture-phase click handler, consumed by the preference change.
let origin: ThemeOrigin | null = null;

function currentPref(): ThemePref {
  const value = document.documentElement.dataset.themePref;
  return value === "light" || value === "dark" || value === "system" ? value : readPref();
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [pref, setPref] = useState<ThemePref>("system");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const sync = () => setPref(currentPref());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (currentPref() === "system") applyTheme("system");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY || e.key === null) {
        applyTheme(readPref());
        sync();
      }
    };
    applyTheme(currentPref());
    sync();
    setMounted(true);
    mq.addEventListener("change", onChange);
    window.addEventListener("storage", onStorage);
    window.addEventListener(THEME_CHANGE, sync);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(THEME_CHANGE, sync);
    };
  }, []);

  function resolvedDark(pref: ThemePref) {
    return pref === "dark" || (pref === "system" && systemPrefersDark());
  }

  // The shared button handles its own click, so remember where the toggle sits
  // during the capture phase and use that point as the reveal origin.
  function rememberOrigin(event: MouseEvent<HTMLSpanElement>) {
    const target = event.target instanceof Element ? event.target.closest("button") : null;
    const rect = (target ?? event.currentTarget).getBoundingClientRect();
    origin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  function cycle() {
    const current = currentPref();
    const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
    const fromDark = document.documentElement.getAttribute("data-theme") === "dark";
    const toDark = resolvedDark(next);
    const clickOrigin = origin;
    origin = null;
    const commit = () => {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // The document still remembers this choice until reload.
      }
      applyTheme(next);
      // Flush so the toggle icon is part of the new view-transition snapshot.
      flushSync(() => {
        window.dispatchEvent(new Event(THEME_CHANGE));
      });
    };
    if (fromDark === toDark) {
      commit();
      return;
    }
    revealThemeChange(commit, clickOrigin, toDark);
  }

  const label = `Theme: ${pref}. Switch to ${ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length]}`;
  const Icon = pref === "light" ? Sun : pref === "dark" ? Moon : Monitor;

  return (
    <span className="contents" onClickCapture={rememberOrigin}>
    <SharedThemeToggle
      preference={mounted ? pref : "system"}
      onPreferenceChange={() => cycle()}
      variant="ghost"
      className={"inline-flex h-9 w-9 shrink-0 items-center justify-center px-0 " + className}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </SharedThemeToggle>
    </span>
  );
}
