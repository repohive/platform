import { redirect } from "next/navigation";
import { requireReferencePage } from "@/lib/reference-page";
import { REFERENCE_STYLE_PATH } from "@/lib/return-path";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The standalone Styles page was replaced by the Colors tab of the Pattern library.
export default async function StylesReference() {
  await requireReferencePage(REFERENCE_STYLE_PATH);
  redirect("/reference/pattern?tab=colors");
}
