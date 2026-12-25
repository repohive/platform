import type { Metadata } from "next";
import { requireReferencePage } from "@/lib/reference-page";
import { REFERENCE_PATTERN_PATH } from "@/lib/return-path";
import { loadReferenceCatalog } from "@/lib/reference-catalog";
import { ReferenceFrame } from "../ReferenceFrame";
import { PatternLibrary } from "./PatternLibrary";
import { PATTERN_TABS, type PatternTab } from "./pattern-tabs";
import { PatternCatalog } from "./PatternCatalog";

const safeCss = (css: string) => css.replace(/<\/(style|script)/gi, "");

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pattern reference" };

export default async function PatternsReference({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireReferencePage(REFERENCE_PATTERN_PATH);
  const params = await searchParams;
  const requested = typeof params.tab === "string" ? params.tab : "css";
  const tab: PatternTab = PATTERN_TABS.some(t => t.id === requested) ? requested as PatternTab : "css";
  const catalog = await loadReferenceCatalog();
  return (
    <ReferenceFrame active={REFERENCE_PATTERN_PATH} title="Pattern">
      {catalog ? (
        <>
        {/* Serve the catalog's own rh-* stylesheet so examples match the latest libs
            classes even while Platform still pins an older published package. */}
        {catalog.css.patterns ? (
          <style data-reference-patterns="" dangerouslySetInnerHTML={{ __html: safeCss(catalog.css.patterns) }} />
        ) : null}
        <PatternLibrary
          tab={tab}
          patterns={catalog.patterns}
          categories={catalog.categories}
          colors={catalog.colors}
          css={catalog.css}
          source={catalog.source}
        />
        </>
      ) : (
        <PatternCatalog />
      )}
    </ReferenceFrame>
  );
}
