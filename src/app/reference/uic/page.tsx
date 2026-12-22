import type { Metadata } from "next";
import { REFERENCE_UI_PATH } from "@/lib/return-path";
import { requireReferencePage } from "@/lib/reference-page";
import { referenceBundle, STORYBOOK_ENTRY } from "@/lib/reference-bundle";
import { ReferenceFrame } from "../ReferenceFrame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Components reference" };

export default async function ComponentsReference() {
  await requireReferencePage(REFERENCE_UI_PATH);
  const bundle = await referenceBundle();
  return (
    <ReferenceFrame active={REFERENCE_UI_PATH} title="Components">
      {bundle ? (
        <iframe
          src={STORYBOOK_ENTRY}
          title="RepoHive component Storybook"
          referrerPolicy="no-referrer"
          className="block min-h-[72dvh] w-full rounded-xl border border-line bg-surface"
        />
      ) : (
        <p role="status" className="rounded-lg border border-line bg-surface p-4 text-sm text-muted">
          The verified component bundle is not available in this environment.
        </p>
      )}
    </ReferenceFrame>
  );
}
