"use client";

import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ToastProvider, Toaster, useToast } from "@repohive/ui-components";

/** Mounts the floating toast viewport for a layout without shifting page content. */
export function ToastScope({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider position="top-right" maxVisible={5}>
      {children}
      <Toaster />
    </ToastProvider>
  );
}

type Setter = Dispatch<SetStateAction<string | null>>;

/**
 * Drop-in replacement for `useState<string | null>` feedback state.
 * Non-empty values are announced as floating toasts; the returned value keeps
 * working for any inline conditions that still read it.
 */
export function useToastState(tone: "success" | "danger"): [string | null, Setter] {
  const [value, setValue] = useState<string | null>(null);
  const toast = useToast();
  const current = useRef<string | null>(null);
  const set = useCallback<Setter>((next) => {
    const resolved = typeof next === "function" ? next(current.current) : next;
    current.current = resolved;
    setValue(resolved);
    if (resolved) {
      if (tone === "success") toast.success(resolved);
      else toast.danger(resolved);
    }
  }, [toast, tone]);
  return [value, set];
}
