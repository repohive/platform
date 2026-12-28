"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Link between /login and /signup that carries the current query string
 * (?r=, ?next=, ?plan=) across the swap. The query is read after mount so
 * the server and first client render agree.
 */
export function AuthSwitchLink({ to, className, children }: {
  to: "/login" | "/signup";
  className?: string;
  children: ReactNode;
}) {
  const [search, setSearch] = useState("");
  useEffect(() => {
    setSearch(window.location.search);
  }, []);
  return (
    <Link href={to + search} className={className}>
      {children}
    </Link>
  );
}
