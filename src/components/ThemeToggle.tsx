"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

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

  function cycle() {
    const next = ORDER[(ORDER.indexOf(currentPref()) + 1) % ORDER.length];
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The document still remembers this choice until reload.
    }
    applyTheme(next);
    window.dispatchEvent(new Event(THEME_CHANGE));
  }

  const label = `Theme: ${pref}. Switch to ${ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length]}`;
  const Icon = pref === "light" ? Sun : pref === "dark" ? Moon : Monitor;

  return (
    <button
      type="button"
      onClick={cycle}
      aria-label={mounted ? label : "Switch theme"}
      title={mounted ? label : "Switch theme"}
      className={
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line text-muted hover:text-ink hover:border-line-strong transition-colors cursor-pointer " +
        className
      }
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
