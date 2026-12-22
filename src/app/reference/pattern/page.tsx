import type { Metadata } from "next";
import { requireReferencePage } from "@/lib/reference-page";
import { REFERENCE_PATTERN_PATH } from "@/lib/return-path";
import { ReferenceFrame } from "../ReferenceFrame";
import { PatternCatalog } from "./PatternCatalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pattern reference" };

export default async function PatternsReference() {
  await requireReferencePage(REFERENCE_PATTERN_PATH);
  return (
    <ReferenceFrame active={REFERENCE_PATTERN_PATH} title="Patterns">
      <p className="max-w-prose text-sm leading-relaxed text-muted">
        Inspect the shared classes loaded by Platform. Search by selector, CSS property or token.
        Pair modifier classes with their base class, as shown in Styles.
      </p>
      <PatternCatalog />
    </ReferenceFrame>
  );
}
