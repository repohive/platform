import type { Metadata } from "next";
import { REFERENCE_STYLE_PATH } from "@/lib/return-path";
import { requireReferencePage } from "@/lib/reference-page";
import { ReferenceFrame } from "../ReferenceFrame";
import "./reference-patterns.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Styles reference" };

export default async function StylesReference() {
  await requireReferencePage(REFERENCE_STYLE_PATH);
  return (
    <ReferenceFrame active={REFERENCE_STYLE_PATH} title="Styles">
      <p className="max-w-prose text-sm leading-relaxed text-muted">
        Preview the styles bundled into Platform. Use these with semantic HTML and app-local
        overrides; this page is not a stylesheet endpoint.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rh-card space-y-3" aria-labelledby="buttons-title">
          <h2 id="buttons-title" className="font-semibold">Buttons</h2>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rh-button rh-button-primary">Primary</button>
            <button type="button" className="rh-button rh-button-secondary">Secondary</button>
            <button type="button" className="rh-button" disabled>Disabled</button>
          </div>
        </section>
        <section className="rh-card space-y-3" aria-labelledby="fields-title">
          <h2 id="fields-title" className="font-semibold">Input fields</h2>
          <div className="rh-field">
            <label htmlFor="sample-name">Display name</label>
            <input id="sample-name" className="rh-input" placeholder="Example name" autoComplete="off" />
          </div>
          <div className="rh-field">
            <label htmlFor="sample-invalid">Example error</label>
            <input id="sample-invalid" className="rh-input" aria-invalid="true" aria-describedby="sample-help" />
            <p id="sample-help" className="text-sm text-muted">Enter a display name.</p>
          </div>
        </section>
        <section className="rh-card space-y-3 md:col-span-2" aria-labelledby="feedback-title">
          <h2 id="feedback-title" className="font-semibold">Badges and feedback</h2>
          <span className="rh-badge">Example badge</span>
          <div className="rh-alert rh-alert-info">An informational callout.</div>
          <div className="rh-alert rh-alert-warning">A warning callout.</div>
        </section>
      </div>
    </ReferenceFrame>
  );
}
