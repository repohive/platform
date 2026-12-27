"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import type { ColorEntry, PatternEntry } from "@/lib/reference-catalog";
import { CopyButton, DownloadJsonButton } from "../CopyButton";
import styles from "./pattern-library.module.css";

import { PATTERN_TABS, type PatternTab } from "./pattern-tabs";
import { Select, Button } from "@repohive/ui-components";

type Props = {
  tab: PatternTab;
  patterns: PatternEntry[];
  categories: string[];
  colors: ColorEntry[];
  css: { tokens: string; patterns: string };
  source: "published" | "installed";
};

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-");

function formatRule(selector: string, context: string[], style: Record<string, string>): string {
  const depth = context.length;
  const inner = "  ".repeat(depth + 1);
  const body = Object.entries(style).map(([k, v]) => inner + k + ": " + v + ";").join("\n");
  let text = "  ".repeat(depth) + selector + " {\n" + body + "\n" + "  ".repeat(depth) + "}";
  for (let i = depth - 1; i >= 0; i--) {
    const pad = "  ".repeat(i);
    text = pad + context[i] + " {\n" + text.split("\n").map(l => "  " + l).join("\n") + "\n" + pad + "}";
  }
  return text;
}

function entryCss(entry: PatternEntry): string {
  return entry.rules.map(r => formatRule(r.selector, r.context, r.style)).join("\n\n");
}

function entryJson(entry: PatternEntry) {
  return {
    [entry.name]: entry.rules.map(r => ({
      selector: r.selector,
      ...(r.context.length ? { context: r.context } : {}),
      style: r.style,
    })),
  };
}

function DownloadTextButton({ text, filename, label, type }: { text: string; filename: string; label: string; type: string }) {
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Button type="button" onClick={download}>{label}</Button>;
}

function Code({ children, label }: { children: string; label: string }) {
  return (
    <pre tabIndex={0} aria-label={label}
      className={"rh-margin-0 rh-padding-12 rh-radius-md rh-border rh-surface-canvas rh-font-mono rh-text-xs " + styles.code}><code>{children}</code></pre>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="rh-display-flex-col rh-gap-12" aria-label={title}>
      <div>
        <h2 className="rh-margin-0 rh-text-xl rh-font-semibold">{title}</h2>
        {description ? <p className="rh-margin-0 rh-margin-top-4 rh-text-sm text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function CssClasses({ patterns, categories, css, source }: Pick<Props, "patterns" | "categories" | "css" | "source">) {
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("all");
  const query = filter.trim().toLowerCase();
  const fullCss = (css.tokens ? css.tokens.trimEnd() + "\n\n" : "") + css.patterns;
  const showTokens = Boolean(css.tokens) && (category === "all" || category === "Tokens") &&
    (!query || "tokens :root color variables".includes(query) || css.tokens.toLowerCase().includes(query));
  const visible = useMemo(() => patterns.filter(p =>
    (category === "all" || p.category === category) &&
    (!query || p.name.toLowerCase().includes(query) || p.category.toLowerCase().includes(query) ||
      JSON.stringify(p.rules).toLowerCase().includes(query))
  ), [patterns, category, query]);
  const grouped = categories.map(c => ({ category: c, entries: visible.filter(p => p.category === c) })).filter(g => g.entries.length);
  const tokenDecls = css.tokens.split("\n").filter(l => l.trim().startsWith("--")).length;

  return (
    <Section title="CSS classes" description="Formatted source of the RepoHive :root color variables and every .rh-* pattern and utility class.">
      <div className="rh-display-flex-row rh-flex-wrap rh-items-end rh-gap-12">
        <label className={"rh-field " + styles.grow}>
          Search CSS classes
          <input type="search" className="rh-input" placeholder="Try rh-margin-top-2, flex-direction or --rh-accent"
            value={filter} onChange={e => setFilter(e.currentTarget.value)} />
        </label>
        <label className={"rh-field " + styles.narrow}>
          Category
          <Select
            aria-label="Category"
            emptyMessage="No categories available"
            fullWidth
            value={category}
            onValueChange={(v) => setCategory(v ?? "all")}
            options={[
              { value: "all", label: `All categories (${patterns.length})` },
              ...(css.tokens ? [{ value: "Tokens", label: "Tokens (:root variables)" }] : []),
              ...categories.map((c) => ({
                value: c,
                label: `${c} (${patterns.filter((p) => p.category === c).length})`,
              })),
            ]}
          />
        </label>
        <CopyButton text={fullCss} label="Copy CSS" />
        <DownloadTextButton text={fullCss} filename="repohive-patterns.css" label="Download CSS" type="text/css" />
        <DownloadJsonButton data={{ format: "repohive.reference-catalog.v1", categories, patterns }} filename="repohive-patterns.json" />
      </div>
      <p role="status" className="rh-margin-0 rh-text-sm text-muted">
        {visible.length} of {patterns.length} classes
        {source === "installed" ? " · from the design packages installed in this Platform build" : " · from the latest published libs reference bundle"}
      </p>

      {showTokens ? (
        <article className={"rh-border rh-radius-lg rh-surface-panel " + styles.clip} aria-labelledby="tokens-title">
          <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-8 rh-padding-horizontal-16 rh-padding-vertical-10 rh-border-bottom">
            <h3 id="tokens-title" className="rh-margin-0 rh-font-mono rh-text-sm rh-font-semibold">:root color variables ({tokenDecls})</h3>
            <CopyButton text={css.tokens} label="Copy tokens" />
          </div>
          <pre tabIndex={0} aria-label="RepoHive token CSS" className={"rh-margin-0 rh-padding-16 rh-surface-canvas rh-font-mono rh-text-xs " + styles.code}><code>{css.tokens.trimEnd()}</code></pre>
        </article>
      ) : null}

      {grouped.map(g => (
        <section key={g.category} id={"category-" + slug(g.category)} className="rh-display-flex-col rh-gap-12" aria-label={g.category}>
          <h3 className="rh-margin-0 rh-text-lg rh-font-semibold">{g.category} <span className="rh-font-mono rh-text-sm text-muted">{g.entries.length}</span></h3>
          {g.entries.map(entry => {
            const plain = entry.name.slice(1);
            const ruleCss = entryCss(entry);
            const json = JSON.stringify(entryJson(entry), null, 2);
            return (
              <article key={entry.name} id={plain} className={"rh-border rh-radius-lg rh-surface-panel " + styles.clip} aria-label={entry.name}>
                <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-8 rh-padding-horizontal-16 rh-padding-vertical-10 rh-border-bottom">
                  <div className="rh-display-flex-row rh-items-center rh-gap-8">
                    <span className="rh-font-mono rh-text-sm rh-font-semibold">{entry.name}</span>
                    <span className="rh-badge">{entry.kind}</span>
                  </div>
                  <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
                    <CopyButton text={plain} label="Copy class" />
                    <CopyButton text={ruleCss} label="Copy CSS" />
                    <CopyButton text={json} label="Copy JSON" />
                  </div>
                </div>
                <div className={styles.ruleGrid}>
                  <pre tabIndex={0} aria-label={entry.name + " CSS rule"} className={"rh-margin-0 rh-padding-16 rh-surface-canvas rh-font-mono rh-text-xs " + styles.code}><code>{ruleCss}</code></pre>
                  <pre tabIndex={0} aria-label={entry.name + " formatted JSON"} className={"rh-margin-0 rh-padding-16 rh-surface-canvas rh-font-mono rh-text-xs text-muted " + styles.code}><code>{json}</code></pre>
                </div>
              </article>
            );
          })}
        </section>
      ))}
      {!grouped.length && !showTokens ? (
        <div className="rh-card rh-display-flex-col rh-gap-12">
          <p className="rh-margin-0">No matching classes.</p>
          <div><Button type="button" onClick={() => { setFilter(""); setCategory("all"); }}>Clear filters</Button></div>
        </div>
      ) : null}
    </Section>
  );
}

function readableOn(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#141413";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#141413" : "#f7f5f0";
}

function Swatch({ color }: { color: ColorEntry }) {
  const same = color.light.toLowerCase() === color.dark.toLowerCase();
  const classes = [color.classes.text, color.classes.background, color.classes.border].filter(Boolean);
  const modes: [string, string][] = same ? [["Light & dark", color.light]] : [["Light", color.light], ["Dark", color.dark]];
  return (
    <div className={"rh-border rh-radius-lg rh-surface-panel " + styles.clip} data-color={color.name}>
      <div className={same ? styles.swatchSingle : styles.swatchPair}>
        {modes.map(([mode, hex]) => (
          <div key={mode} className={"rh-display-flex-col rh-justify-between rh-padding-12 " + styles.swatch} style={{ background: hex, color: readableOn(hex) }}>
            <span className="rh-text-xs rh-font-semibold" style={{ opacity: 0.8 }}>{mode}</span>
            <span>
              <span className="rh-display-block rh-text-sm rh-font-semibold">{color.name}</span>
              <span className="rh-display-block rh-font-mono rh-text-xs">{hex.toUpperCase()}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="rh-display-flex-col rh-gap-6 rh-padding-12 rh-border-top">
        <div className="rh-display-flex-row rh-items-center rh-justify-between rh-gap-8">
          <code className="rh-font-mono rh-text-xs">{color.variable}</code>
          <CopyButton text={color.variable} label="Copy" />
        </div>
        <p className="rh-margin-0 rh-text-xs text-muted">{color.usage}{color.aliasOf ? " · alias of " + color.aliasOf : ""}</p>
        {classes.length ? (
          <div className="rh-display-flex-row rh-flex-wrap rh-gap-4">
            {classes.map(c => <code key={c} className="rh-badge rh-font-mono">{c}</code>)}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Colors({ colors }: { colors: ColorEntry[] }) {
  const [filter, setFilter] = useState("");
  const query = filter.trim().toLowerCase();
  const visible = colors.filter(c => !query || [c.name, c.variable, c.category, c.usage, c.light, c.dark].join(" ").toLowerCase().includes(query));
  const groups: { title: string; entries: ColorEntry[] }[] = [];
  for (const c of visible) {
    const title = c.category === "Palette" ? "Palette · " + c.name.split("-")[0] : c.category;
    const g = groups.find(x => x.title === title);
    if (g) g.entries.push(c); else groups.push({ title, entries: [c] });
  }
  return (
    <Section title="Color Scheme" description="Named RepoHive color constants. Each swatch shows the constant name and hex value, with its CSS variable and rh-* color classes below.">
      <div className="rh-display-flex-row rh-flex-wrap rh-items-end rh-gap-12">
        <label className={"rh-field " + styles.grow}>
          Search colors
          <input type="search" className="rh-input" placeholder="Try accent, --rh-canvas or #c23e1b" value={filter} onChange={e => setFilter(e.currentTarget.value)} />
        </label>
        <DownloadJsonButton data={{ format: "repohive.colors.v1", colors }} filename="repohive-colors.json" />
      </div>
      <p role="status" className="rh-margin-0 rh-text-sm text-muted">{visible.length} of {colors.length} named colors</p>
      {groups.map(g => (
        <section key={g.title} className="rh-display-flex-col rh-gap-12" aria-label={g.title}>
          <h3 className="rh-margin-0 rh-text-lg rh-font-semibold">{g.title}</h3>
          <div className={styles.swatchGrid}>
            {g.entries.map(c => <Swatch key={c.name} color={c} />)}
          </div>
        </section>
      ))}
      {!colors.length ? <p role="status">No color constants are available in this environment.</p> : null}
    </Section>
  );
}

const weights = [
  { label: "Regular", cls: "rh-font-regular", value: "400" },
  { label: "Medium", cls: "rh-font-medium", value: "500" },
  { label: "Semibold", cls: "rh-font-semibold", value: "600" },
  { label: "Bold", cls: "rh-font-bold", value: "700" },
  { label: "Mono", cls: "rh-font-mono", value: "monospace" },
];
const sizes = [
  { label: "Headline", cls: "rh-text-xl", size: "1.25rem / 1.75rem" },
  { label: "Title", cls: "rh-text-lg", size: "1.125rem / 1.75rem" },
  { label: "Subheading", cls: "rh-text-md rh-font-semibold", size: "1rem / 1.5rem" },
  { label: "Body Bold", cls: "rh-text-sm rh-font-bold", size: "0.875rem / 1.25rem" },
  { label: "Body", cls: "rh-text-sm", size: "0.875rem / 1.25rem" },
  { label: "Caption", cls: "rh-text-xs", size: "0.75rem / 1rem" },
];

function Row({ children }: { children: ReactNode }) {
  return <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-gap-16 rh-padding-vertical-12 rh-border-bottom">{children}</div>;
}

function Typography() {
  return (
    <div className="rh-display-flex-col rh-gap-32">
      <Section title="Typefaces & weights" description="RepoHive weight utilities. There is no Thin weight; Mono switches to the monospace stack.">
        <div>
          {weights.map(w => (
            <Row key={w.cls}>
              <span className={"rh-text-sm text-muted " + styles.label}>{w.label}</span>
              <span className={w.cls + " rh-text-xl " + styles.specimen} aria-hidden="true">Aa</span>
              <span className={w.cls + " rh-text-md " + styles.sample}>The quick brown fox jumps over the lazy dog</span>
              <code className="rh-font-mono rh-text-xs">{'<p class="' + w.cls + '">'}</code>
              <CopyButton text={w.cls} label="Copy class" />
            </Row>
          ))}
        </div>
        <Code label="Weights snippet">{weights.map(w => '<p class="' + w.cls + '">' + w.label + " (" + w.value + ")</p>").join("\n")}</Code>
      </Section>
      <Section title="Font sizes" description="Named text roles mapped onto the rh-text-* size scale.">
        <div>
          {sizes.map(s => (
            <Row key={s.label}>
              <span className={"rh-text-sm text-muted " + styles.label}>{s.label}</span>
              <span className={s.cls + " " + styles.sample}>RepoHive keeps every repository healthy</span>
              <span className="rh-font-mono rh-text-xs text-muted">{s.size}</span>
              <code className="rh-font-mono rh-text-xs">{'<p class="' + s.cls + '">'}</code>
              <CopyButton text={s.cls} label="Copy class" />
            </Row>
          ))}
        </div>
        <Code label="Font sizes snippet">{sizes.map(s => '<p class="' + s.cls + '">' + s.label + "</p>").join("\n")}</Code>
      </Section>
    </div>
  );
}

const spacing = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48];

function Layout({ patterns }: { patterns: PatternEntry[] }) {
  const has = (c: string) => patterns.some(p => p.name === "." + c);
  return (
    <div className="rh-display-flex-col rh-gap-32">
      <Section title="Grid system" description="Equal-width columns with rh-grid-cols-*.">
        {[1, 2, 3, 4].map(n => (
          <div key={n} className="rh-display-flex-col rh-gap-6">
            <code className="rh-font-mono rh-text-xs">rh-grid-cols-{n}</code>
            <div className={"rh-display-grid rh-grid-cols-" + n + " rh-gap-8"}>
              {Array.from({ length: n * 2 }, (_, i) => (
                <div key={i} className="rh-surface-raised rh-radius-md rh-padding-8 rh-text-xs rh-text-center rh-border">{i + 1}</div>
              ))}
            </div>
          </div>
        ))}
        <Code label="Grid snippet">{'<div class="rh-display-grid rh-grid-cols-3 rh-gap-8">\n  <div>1</div>\n  <div>2</div>\n  <div>3</div>\n</div>'}</Code>
      </Section>
      <Section title="Uniform Spacing" description="One pixel scale for margin, padding and gap: 0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48. rh-margin and rh-padding without a number mean 2px.">
        <div className="rh-display-flex-col rh-gap-6">
          {spacing.map(n => (
            <div key={n} className="rh-display-flex-row rh-items-center rh-gap-12">
              <code className={"rh-font-mono rh-text-xs " + styles.spacingLabel}>rh-margin-{n} · rh-padding-{n} · rh-gap-{n}</code>
              <span aria-hidden="true" className={styles.bar} style={{ width: Math.max(n, 1) * 4 }} />
              <span className="rh-text-xs text-muted">{n}px</span>
            </div>
          ))}
        </div>
        <p className="rh-margin-0 rh-text-sm text-muted">
          Direction variants: <code className="rh-font-mono">-vertical-</code>, <code className="rh-font-mono">-horizontal-</code>, <code className="rh-font-mono">-top-</code>, <code className="rh-font-mono">-right-</code>, <code className="rh-font-mono">-bottom-</code>, <code className="rh-font-mono">-left-</code>
          {has("rh-margin-horizontal-auto") ? <>, plus <code className="rh-font-mono">rh-margin-auto</code> and <code className="rh-font-mono">rh-margin-horizontal-auto</code></> : null}.
        </p>
        <Code label="Spacing snippet">{'<div class="rh-margin-top-16 rh-padding-horizontal-12 rh-display-flex-row rh-gap-8">…</div>'}</Code>
      </Section>
    </div>
  );
}

function Fonts() {
  const stacks = [
    { label: "Sans (UI)", family: "var(--font-sans), ui-sans-serif, system-ui, -apple-system, sans-serif", stack: "IBM Plex Sans, ui-sans-serif, system-ui, -apple-system, sans-serif", cls: "" },
    { label: "Mono (code)", family: "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace", stack: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace", cls: "rh-font-mono" },
    { label: "Display (serif)", family: "var(--font-serif), Georgia, 'Times New Roman', serif", stack: "Instrument Serif, Georgia, Times New Roman, serif", cls: "font-display" },
  ];
  return (
    <Section title="Fonts" description="RepoHive font stacks used by Platform and the shared components.">
      {stacks.map(s => (
        <div key={s.label} className="rh-border rh-radius-lg rh-surface-panel rh-padding-16 rh-display-flex-col rh-gap-8">
          <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-8">
            <span className="rh-text-sm rh-font-semibold">{s.label}</span>
            {s.cls ? <code className="rh-font-mono rh-text-xs">{s.cls}</code> : <span className="rh-text-xs text-muted">default</span>}
          </div>
          <p className={"rh-margin-0 " + s.cls + " " + styles.fontBig} style={{ fontFamily: s.family }}>Aa Bb Cc 0123</p>
          <p className={"rh-margin-0 " + s.cls} style={{ fontFamily: s.family }}>ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789</p>
          <code className="rh-font-mono rh-text-xs text-muted">font-family: {s.stack};</code>
        </div>
      ))}
    </Section>
  );
}

function Example({ title, classes, children, code }: { title: string; classes: string[]; children: ReactNode; code: string }) {
  return (
    <div className="rh-border rh-radius-lg rh-surface-panel rh-padding-16 rh-display-flex-col rh-gap-12 rh-min-width-0">
      <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-8">
        <h3 className="rh-margin-0 rh-text-md rh-font-semibold">{title}</h3>
        <div className="rh-display-flex-row rh-flex-wrap rh-gap-4">
          {classes.map(c => <code key={c} className="rh-badge rh-font-mono">{c}</code>)}
        </div>
      </div>
      <div className="rh-surface-canvas rh-border rh-radius-md rh-padding-12" style={{ minHeight: "5rem" }}>{children}</div>
      <Code label={title + " snippet"}>{code}</Code>
    </div>
  );
}

const box = "rh-surface-raised rh-border rh-radius-md rh-padding-8 rh-text-xs";

function Center() {
  return (
    <Section title="Center elements" description="Center content horizontally and vertically with flex utilities or automatic horizontal margins.">
      <div className={styles.exampleGrid}>
        <Example title="Flex center" classes={["rh-display-flex", "rh-items-center", "rh-justify-center"]}
          code={'<div class="rh-display-flex rh-items-center rh-justify-center">\n  <div>Centered</div>\n</div>'}>
          <div className={"rh-display-flex rh-items-center rh-justify-center " + styles.tall}><div className={box}>Centered</div></div>
        </Example>
        <Example title="Horizontal auto margins" classes={["rh-margin-horizontal-auto", "rh-width-fit"]}
          code={'<div class="rh-margin-horizontal-auto rh-width-fit">Centered block</div>'}>
          <div className={"rh-margin-horizontal-auto rh-width-fit " + box}>Centered block</div>
        </Example>
        <Example title="Center a column" classes={["rh-display-flex-col", "rh-items-center", "rh-justify-center", "rh-gap-8"]}
          code={'<div class="rh-display-flex-col rh-items-center rh-justify-center rh-gap-8">\n  <div>One</div>\n  <div>Two</div>\n</div>'}>
          <div className={"rh-display-flex-col rh-items-center rh-justify-center rh-gap-8 " + styles.taller}><div className={box}>One</div><div className={box}>Two</div></div>
        </Example>
        <Example title="Center text" classes={["rh-text-center"]} code={'<p class="rh-text-center">Centered text</p>'}>
          <p className="rh-text-center rh-margin-0">Centered text</p>
        </Example>
      </div>
    </Section>
  );
}

function Helpers({ patterns }: { patterns: PatternEntry[] }) {
  const groups: [string, RegExp][] = [
    ["Borders and radius", /^rh-(border|radius)/],
    ["Surfaces and cursor", /^rh-(surface|cursor)-/],
    ["Position and overflow", /^rh-(position|overflow)-/],
    ["Sizing", /^rh-(width|min-width|height)-/],
  ];
  return (
    <div className="rh-display-flex-col rh-gap-32">
      <Section title="Helpers" description="Small single-purpose utilities for borders, radius, surfaces, overflow, cursor and sizing.">
        <div className={styles.exampleGrid}>
          <Example title="Radius" classes={["rh-radius-sm", "rh-radius-md", "rh-radius-lg", "rh-radius-xl", "rh-radius-full"]} code={'<div class="rh-radius-lg rh-border">Rounded</div>'}>
            <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
              {["rh-radius-sm", "rh-radius-md", "rh-radius-lg", "rh-radius-xl", "rh-radius-full"].map(c => <div key={c} className={box + " " + c}>{c.replace("rh-radius-", "")}</div>)}
            </div>
          </Example>
          <Example title="Surfaces" classes={["rh-surface-canvas", "rh-surface-panel", "rh-surface-raised", "rh-surface-subtle"]} code={'<div class="rh-surface-raised rh-border rh-radius-md">Raised</div>'}>
            <div className="rh-display-flex-row rh-flex-wrap rh-gap-8">
              {["rh-surface-canvas", "rh-surface-panel", "rh-surface-raised", "rh-surface-subtle"].map(c => <div key={c} className={"rh-border rh-radius-md rh-padding-8 rh-text-xs " + c}>{c.replace("rh-surface-", "")}</div>)}
            </div>
          </Example>
          <Example title="Overflow" classes={["rh-overflow-hidden", "rh-overflow-auto"]} code={'<div class="rh-overflow-auto" style="max-height: 4rem">…</div>'}>
            <div className={"rh-overflow-auto rh-border rh-radius-md rh-padding-8 rh-text-xs " + styles.scroll}>
              {Array.from({ length: 8 }, (_, i) => <div key={i}>Scrollable line {i + 1}</div>)}
            </div>
          </Example>
          <Example title="Cursor" classes={["rh-cursor-pointer", "rh-cursor-not-allowed"]} code={'<span class="rh-cursor-pointer">Clickable</span>'}>
            <div className="rh-display-flex-row rh-gap-8">
              <span className={box + " rh-cursor-pointer"}>pointer</span>
              <span className={box + " rh-cursor-not-allowed"}>not-allowed</span>
            </div>
          </Example>
        </div>
      </Section>
      {groups.map(([title, re]) => {
        const list = patterns.filter(p => re.test(p.name.slice(1)) && !p.name.startsWith(".rh-border-color-"));
        return list.length ? (
          <Section key={title} title={title}>
            <div className="rh-display-flex-row rh-flex-wrap rh-gap-6">
              {list.map(p => <code key={p.name} className="rh-badge rh-font-mono">{p.name.slice(1)}</code>)}
            </div>
          </Section>
        ) : null;
      })}
    </div>
  );
}

function Layouts() {
  return (
    <Section title="Layouts" description="Flex rows and columns, wrapping, alignment and gap.">
      <div className={styles.exampleGrid}>
        <Example title="Row" classes={["rh-display-flex-row", "rh-gap-8"]} code={'<div class="rh-display-flex-row rh-gap-8">\n  <div>1</div><div>2</div><div>3</div>\n</div>'}>
          <div className="rh-display-flex-row rh-gap-8">{[1, 2, 3].map(n => <div key={n} className={box}>{n}</div>)}</div>
        </Example>
        <Example title="Column" classes={["rh-display-flex-col", "rh-gap-8"]} code={'<div class="rh-display-flex-col rh-gap-8">\n  <div>1</div><div>2</div><div>3</div>\n</div>'}>
          <div className="rh-display-flex-col rh-gap-8">{[1, 2, 3].map(n => <div key={n} className={box}>{n}</div>)}</div>
        </Example>
        <Example title="Space between" classes={["rh-display-flex-row", "rh-justify-between", "rh-items-center"]} code={'<div class="rh-display-flex-row rh-justify-between rh-items-center">\n  <div>Left</div><div>Right</div>\n</div>'}>
          <div className="rh-display-flex-row rh-justify-between rh-items-center"><div className={box}>Left</div><div className={box}>Right</div></div>
        </Example>
        <Example title="Wrap" classes={["rh-display-flex-row", "rh-flex-wrap", "rh-gap-8"]} code={'<div class="rh-display-flex-row rh-flex-wrap rh-gap-8">…</div>'}>
          <div className={"rh-display-flex-row rh-flex-wrap rh-gap-8 " + styles.wrapBox}>{[1, 2, 3, 4, 5, 6].map(n => <div key={n} className={box}>{n}</div>)}</div>
        </Example>
        <Example title="Reverse row" classes={["rh-display-flex-row-reverse", "rh-gap-8"]} code={'<div class="rh-display-flex-row-reverse rh-gap-8">\n  <div>1</div><div>2</div><div>3</div>\n</div>'}>
          <div className="rh-display-flex-row-reverse rh-gap-8">{[1, 2, 3].map(n => <div key={n} className={box}>{n}</div>)}</div>
        </Example>
        <Example title="Grow" classes={["rh-display-flex-row", "rh-flex-1", "rh-gap-8"]} code={'<div class="rh-display-flex-row rh-gap-8">\n  <div class="rh-flex-1">Grows</div><div>Fixed</div>\n</div>'}>
          <div className="rh-display-flex-row rh-gap-8"><div className={"rh-flex-1 " + box}>Grows</div><div className={box}>Fixed</div></div>
        </Example>
      </div>
    </Section>
  );
}

function TextManipulation({ colors }: { colors: ColorEntry[] }) {
  const textColors = ["ink", "ink-secondary", "ink-muted", "muted", "accent", "success", "warning", "danger", "info"]
    .filter(n => colors.some(c => c.name === n && c.classes.text));
  const long = "stashdev-arcade/a-very-long-repository-name-that-does-not-fit-inside-its-container";
  return (
    <Section title="Text manipulation" description="Alignment, truncation, wrapping and text colors.">
      <div className={styles.exampleGrid}>
        <Example title="Alignment" classes={["rh-text-left", "rh-text-center", "rh-text-right"]} code={'<p class="rh-text-left">Left</p>\n<p class="rh-text-center">Center</p>\n<p class="rh-text-right">Right</p>'}>
          <p className="rh-text-left rh-margin-0 rh-text-sm">Left</p>
          <p className="rh-text-center rh-margin-0 rh-text-sm">Center</p>
          <p className="rh-text-right rh-margin-0 rh-text-sm">Right</p>
        </Example>
        <Example title="Truncate" classes={["rh-truncate"]} code={'<p class="rh-truncate">' + long + "</p>"}>
          <p className={"rh-truncate rh-margin-0 rh-text-sm " + styles.truncateBox}>{long}</p>
        </Example>
        <Example title="No wrap" classes={["rh-whitespace-nowrap"]} code={'<span class="rh-whitespace-nowrap">Never wraps onto a new line</span>'}>
          <span className="rh-whitespace-nowrap rh-text-sm">Never wraps onto a new line</span>
        </Example>
        <Example title="Text colors" classes={textColors.length ? textColors.map(n => "rh-color-" + n) : ["rh-text-muted"]}
          code={textColors.length ? textColors.map(n => '<span class="rh-color-' + n + '">' + n + "</span>").join("\n") : '<span class="rh-text-muted">Muted</span>'}>
          <div className="rh-display-flex-row rh-flex-wrap rh-gap-12">
            {textColors.length ? textColors.map(n => <span key={n} className={"rh-text-sm rh-font-semibold rh-color-" + n}>{n}</span>)
              : ["rh-text-primary", "rh-text-secondary", "rh-text-muted", "rh-text-success", "rh-text-warning", "rh-text-danger"].map(c => <span key={c} className={"rh-text-sm rh-font-semibold " + c}>{c}</span>)}
          </div>
        </Example>
      </div>
    </Section>
  );
}

export function PatternLibrary(props: Props) {
  const { tab } = props;
  const groups = ["", "Design", "Styling"];
  return (
    <div className={styles.library}>
      <nav aria-label="Pattern library" className={styles.sidebar}>
        {groups.map(group => (
          <div key={group || "top"} className="rh-display-flex-col rh-gap-2 rh-margin-bottom-8">
            {group ? <p className={"rh-margin-0 rh-padding-horizontal-12 rh-padding-vertical-6 rh-text-xs rh-font-semibold text-muted " + styles.groupLabel}>{group}</p> : null}
            <div className={styles.navItems}>
              {PATTERN_TABS.filter(t => t.group === group).map(t => (
                <Link key={t.id} href={t.id === "css" ? "/reference/pattern" : "/reference/pattern?tab=" + t.id} prefetch={false}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={"rh-display-flex rh-items-center rh-padding-horizontal-12 rh-radius-md rh-text-sm rh-font-medium " + styles.navItem + " " + (tab === t.id ? "rh-surface-raised text-ink" : "text-muted")}>
                  {t.label}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className={styles.content}>
        {tab === "css" ? <CssClasses patterns={props.patterns} categories={props.categories} css={props.css} source={props.source} /> : null}
        {tab === "colors" ? <Colors colors={props.colors} /> : null}
        {tab === "typography" ? <Typography /> : null}
        {tab === "layout" ? <Layout patterns={props.patterns} /> : null}
        {tab === "fonts" ? <Fonts /> : null}
        {tab === "center" ? <Center /> : null}
        {tab === "helpers" ? <Helpers patterns={props.patterns} /> : null}
        {tab === "layouts" ? <Layouts /> : null}
        {tab === "text" ? <TextManipulation colors={props.colors} /> : null}
      </div>
    </div>
  );
}
