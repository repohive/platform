import type { Metadata } from "next";
import Link from "next/link";
import { requireReferencePage } from "@/lib/reference-page";
import { REFERENCE_PATTERN_PATH, REFERENCE_UI_PATH } from "@/lib/return-path";
import { ReferenceFrame } from "./ReferenceFrame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "References" };

const links = [
  { href: REFERENCE_UI_PATH, label: "UI Components", description: "Storybook for the Generic and Business components." },
  { href: REFERENCE_PATTERN_PATH, label: "Pattern", description: "CSS classes, colors, typography, layout and styling helpers." },
] as const;

export default async function ReferencesHub() {
  await requireReferencePage("/reference");
  return (
    <ReferenceFrame active="/reference" title="References">
      <ul className="rh-margin-0 rh-padding-0 rh-display-flex-col rh-gap-12" style={{ listStyle: "none", maxWidth: "40rem" }}>
        {links.map(link => (
          <li key={link.href}>
            <Link href={link.href} prefetch={false} className="rh-card rh-display-flex-col rh-gap-4" style={{ textDecoration: "none", display: "flex", flexDirection: "column" }}>
              <span className="rh-text-lg rh-font-semibold text-ink">{link.label}</span>
              <span className="rh-text-sm text-muted">{link.description}</span>
              <code className="rh-font-mono rh-text-xs text-muted">{link.href}</code>
            </Link>
          </li>
        ))}
      </ul>
    </ReferenceFrame>
  );
}
