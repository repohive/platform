"use client";

import { useEffect, useState } from "react";

type Rule = { selector: string; context: string[]; style: Record<string, string> };
type Catalog = { classes: Record<string, Rule[]>; tokens: Rule[] };

// Read only the shared selectors from the same CSS cascade as the examples.
// Retain rule order and inactive states (including dark mode and reduced motion).
function readCatalog(): Catalog {
  const classes: Catalog["classes"] = {};
  const tokens: Rule[] = [];

  function visit(rules: CSSRuleList, context: string[]) {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        const selector = rule.selectorText;
        const names = new Set(selector.match(/\.rh-[\w-]+/g));
        const root = selector.includes(":root");
        if (!root && !names.size) continue;
        const style: Rule["style"] = {};
        for (const key of Array.from(rule.style)) {
          if (!names.size && !key.startsWith("--rh-")) continue;
          const priority = rule.style.getPropertyPriority(key);
          style[key] = rule.style.getPropertyValue(key).trim() + (priority ? " !" + priority : "");
        }
        if (!Object.keys(style).length) continue;
        const entry = { selector, context, style };
        if (root && !names.size) tokens.push(entry);
        for (const name of names) (classes[name] ??= []).push(entry);
      } else if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) {
        const group = rule.cssText.split("{", 1)[0].trim();
        visit(rule.cssRules, [...context, group]);
      }
    }
  }

  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.disabled || (sheet.href && new URL(sheet.href).origin !== location.origin)) continue;
    try {
      visit(sheet.cssRules, []);
    } catch (error) {
      // A same-origin URL may redirect to an unreadable external font sheet.
      if (!(error instanceof DOMException && error.name === "SecurityError")) throw error;
    }
  }
  return { classes, tokens };
}

function download(catalog: Catalog) {
  const file = new Blob([JSON.stringify(catalog, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "repohive-patterns.json";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Source({ name, rules }: { name: string; rules: Rule[] }) {
  const [feedback, setFeedback] = useState("");
  const json = JSON.stringify({ [name]: rules }, null, 2);

  async function copy() {
    try {
      await navigator.clipboard.writeText(json);
      setFeedback("Copied");
    } catch {
      setFeedback("Select the JSON below to copy it manually.");
    }
  }

  return (
    <section aria-label="Pattern details" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h2 className="font-mono text-sm font-semibold">{name}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="text-xs text-muted">{feedback}</span>
          <button type="button" className="rh-button" onClick={copy}>Copy JSON</button>
        </div>
      </div>
      <pre
        tabIndex={0}
        aria-label="Formatted JSON"
        className="max-h-[65dvh] overflow-auto whitespace-pre-wrap bg-paper p-4 font-mono text-xs leading-6 text-ink [overflow-wrap:anywhere]"
      ><code>{json}</code></pre>
    </section>
  );
}

export function PatternCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [filter, setFilter] = useState("");
  const [selection, setSelection] = useState("");
  useEffect(() => { setCatalog(readCatalog()); }, []);

  if (!catalog) return <p role="status">Reading styles…</p>;
  const names = Object.keys(catalog.classes).sort();
  if (!names.length) return <p role="alert">Shared styles could not be loaded. Reload the page to retry.</p>;
  const entries: Record<string, Rule[]> = { ...catalog.classes, tokens: catalog.tokens };
  const query = filter.trim().toLowerCase();
  const visible = [...names, "tokens"].filter(name =>
    !query || name.includes(query) || JSON.stringify(entries[name]).toLowerCase().includes(query)
  );
  const active = visible.includes(selection) ? selection : visible[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="rh-field w-full sm:max-w-md">
          Search patterns
          <input
            type="search"
            className="rh-input"
            placeholder="Try .rh-input, focus-visible or --rh-accent"
            value={filter}
            onChange={event => { setFilter(event.currentTarget.value); setSelection(""); }}
          />
        </label>
        <button type="button" className="rh-button rh-button-primary" onClick={() => download(catalog)}>
          Download all JSON
        </button>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="min-w-0 space-y-2">
          <p role="status" className="text-sm text-muted">
            {query ? visible.length + " matching entries" : names.length + " classes and theme tokens"}
          </p>
          <nav aria-label="Pattern index" className="flex max-h-48 flex-wrap gap-1 overflow-y-auto p-1 md:max-h-[65dvh] md:flex-col md:flex-nowrap">
            {visible.map(name => (
              <button
                key={name}
                type="button"
                aria-current={name === active ? "true" : undefined}
                className={"min-h-10 shrink-0 rounded-md px-3 text-left font-mono text-xs " +
                  (name === active ? "bg-contrast text-contrast-fg" : "text-muted hover:bg-stone hover:text-ink")}
                onClick={() => setSelection(name)}
              >
                {name === "tokens" ? "Theme tokens" : name}
              </button>
            ))}
          </nav>
        </div>
        {active ? (
          <Source key={active} name={active} rules={entries[active]} />
        ) : (
          <div className="rh-card space-y-3">
            <p>No matching classes or tokens.</p>
            <button type="button" className="rh-button" onClick={() => setFilter("")}>Clear search</button>
          </div>
        )}
      </div>
    </div>
  );
}
