import Link from "next/link";
import { BrandMark } from "./BrandMark";
import { DOCS_URL, SITE_URL } from "@/lib/urls";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-[#ddd8cc] bg-[#f7f5f0]/95 backdrop-blur-sm">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6">
        <a href={SITE_URL} className="flex items-center gap-2.5 group shrink-0">
          <BrandMark className="w-7 h-7 transition-transform duration-200 group-hover:scale-105" />
          <span className="font-semibold tracking-tight text-[#141413] text-[15px]">
            RepoHive
          </span>
          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#efece4] text-[#52514c] border border-[#ddd8cc]">
            platform
          </span>
        </a>

        <nav aria-label="Platform links" className="flex items-center gap-3 sm:gap-5 text-sm shrink-0">
          <a href={SITE_URL} className="hidden sm:inline text-[#52514c] hover:text-[#141413] transition-colors">
            Website
          </a>
          <a href={DOCS_URL} className="hidden sm:inline text-[#52514c] hover:text-[#141413] transition-colors">
            Docs
          </a>
          <Link href="/login" className="whitespace-nowrap py-2 text-[#52514c] hover:text-[#141413] transition-colors">
            Sign in
          </Link>
          <Link
            href="/signup"
            className="whitespace-nowrap px-3 py-2 sm:px-3.5 rounded-md bg-[#181816] text-[#f7f5f0] font-medium hover:bg-[#c23e1b] transition-colors"
          >
            Create account
          </Link>
        </nav>
      </div>
    </header>
  );
}
