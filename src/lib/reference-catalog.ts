import "server-only";
import { referenceAsset, referenceBundle } from "./reference-bundle";

// Written into the private Storybook bundle by repohive/libs CI
// (apps/ui-storybook/scripts/reference-catalog.mjs), so the pattern and color
// references follow libs main as soon as the private bundle is published.
export const REFERENCE_CATALOG_FILE = "repohive-reference-catalog.json";
const maxCatalog = 8 * 1024 * 1024;

export type PatternRule = { selector: string; context: string[]; style: Record<string, string> };
export type PatternEntry = {
  name: string;
  category: string;
  kind: "component" | "utility";
  rules: PatternRule[];
};
export type ColorEntry = {
  name: string;
  variable: string;
  category: string;
  usage: string;
  light: string;
  dark: string;
  aliasOf?: string;
  classes: { text: string; background: string; border: string };
};
export type ReferenceCatalog = {
  source: "published" | "installed";
  categories: string[];
  patterns: PatternEntry[];
  colors: ColorEntry[];
  css: { tokens: string; patterns: string };
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === "string";

function parseRule(v: unknown): PatternRule | null {
  if (!isObject(v) || !isString(v.selector) || !Array.isArray(v.context) || !v.context.every(isString) || !isObject(v.style)) return null;
  const style: Record<string, string> = {};
  for (const [k, val] of Object.entries(v.style)) {
    if (!isString(val)) return null;
    style[k] = val;
  }
  return { selector: v.selector, context: v.context as string[], style };
}

export function parseCatalog(value: unknown): Omit<ReferenceCatalog, "source"> | null {
  if (!isObject(value) || value.format !== "repohive.reference-catalog.v1" ||
      !Array.isArray(value.patterns) || !Array.isArray(value.colors) || !Array.isArray(value.categories) ||
      !value.categories.every(isString) || value.patterns.length > 20000 || value.colors.length > 2000) return null;
  const patterns: PatternEntry[] = [];
  for (const p of value.patterns) {
    if (!isObject(p) || !isString(p.name) || !/^\.rh-[\w-]+$/.test(p.name) || !isString(p.category) ||
        (p.kind !== "component" && p.kind !== "utility") || !Array.isArray(p.rules)) return null;
    const rules: PatternRule[] = [];
    for (const r of p.rules) {
      const rule = parseRule(r);
      if (!rule) return null;
      rules.push(rule);
    }
    patterns.push({ name: p.name, category: p.category, kind: p.kind, rules });
  }
  const colors: ColorEntry[] = [];
  for (const c of value.colors) {
    if (!isObject(c) || !isString(c.name) || !/^[a-z][a-z0-9-]*$/.test(c.name) || !isString(c.variable) ||
        !/^--rh-[\w-]+$/.test(c.variable) || !isString(c.category) || !isString(c.usage) ||
        !isString(c.light) || !isString(c.dark) || !isObject(c.classes) ||
        !isString(c.classes.text) || !isString(c.classes.background) || !isString(c.classes.border)) return null;
    colors.push({
      name: c.name, variable: c.variable, category: c.category, usage: c.usage, light: c.light, dark: c.dark,
      ...(isString(c.aliasOf) ? { aliasOf: c.aliasOf } : {}),
      classes: { text: c.classes.text, background: c.classes.background, border: c.classes.border },
    });
  }
  if (!patterns.length) return null;
  const css = isObject(value.css) && isString(value.css.tokens) && isString(value.css.patterns)
    ? { tokens: value.css.tokens, patterns: value.css.patterns }
    : { tokens: "", patterns: "" };
  return { categories: value.categories as string[], patterns, colors, css };
}

async function publishedCatalog(): Promise<ReferenceCatalog | null> {
  const bundle = await referenceBundle();
  if (!bundle) return null;
  const asset = await referenceAsset(bundle, REFERENCE_CATALOG_FILE);
  if (!asset || asset.bytes.length > maxCatalog) return null;
  try {
    const parsed = parseCatalog(JSON.parse(asset.bytes.toString("utf8")));
    return parsed ? { source: "published", ...parsed } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Fallback: the design packages installed in this Platform build.
// ---------------------------------------------------------------------------

type Item =
  | { type: "comment"; value: string }
  | { type: "open"; value: string }
  | { type: "close" }
  | { type: "statement"; value: string }
  | { type: "text"; value: string };

function tokenize(css: string): Item[] {
  const items: Item[] = [];
  let i = 0;
  let buffer = "";
  const flush = () => { if (buffer.trim()) items.push({ type: "text", value: buffer.trim() }); buffer = ""; };
  while (i < css.length) {
    if (css.startsWith("/*", i)) {
      flush();
      const end = css.indexOf("*/", i + 2);
      if (end < 0) break;
      items.push({ type: "comment", value: css.slice(i + 2, end).trim() });
      i = end + 2;
      continue;
    }
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch) j += css[j] === "\\" ? 2 : 1;
      buffer += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (ch === "{") { items.push({ type: "open", value: buffer.trim() }); buffer = ""; i++; continue; }
    if (ch === "}") { flush(); items.push({ type: "close" }); i++; continue; }
    if (ch === ";") {
      const text = buffer.trim();
      buffer = "";
      if (text) items.push({ type: "statement", value: text });
      i++;
      continue;
    }
    buffer += ch;
    i++;
  }
  flush();
  return items;
}

function splitDeclarations(body: string): Record<string, string> {
  const out: Record<string, string> = {};
  let depth = 0;
  let quote = "";
  let current = "";
  const parts: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) { current += ch; if (ch === quote && body[i - 1] !== "\\") quote = ""; continue; }
    if (ch === '"' || ch === "'") { quote = ch; current += ch; continue; }
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === ";" && depth === 0) { parts.push(current); current = ""; continue; }
    current += ch;
  }
  if (current.trim()) parts.push(current);
  for (const part of parts) {
    const at = part.indexOf(":");
    if (at < 0) continue;
    out[part.slice(0, at).trim()] = part.slice(at + 1).trim().replace(/\s+/g, " ");
  }
  return out;
}

type Block = { prelude: string; context: string[]; body: string; section: string; utilities: boolean };

function blocks(css: string): Block[] {
  const items = tokenize(css);
  const out: Block[] = [];
  const stack: string[] = [];
  let section = "";
  let utilities = false;
  for (let k = 0; k < items.length; k++) {
    const item = items[k];
    if (item.type === "comment") {
      const title = item.value.split("\n")[0].replace(/\.$/, "").trim();
      if (/^Atomic rh-\* utilities/.test(title) || /^Named color utilities/.test(title)) { utilities = true; section = ""; }
      else if (/^Production component styles/.test(title)) section = "";
      else if (title.length <= 60) section = title.replace(/ \(px scale\)$/, "");
      continue;
    }
    if (item.type === "open") {
      const prelude = item.value.replace(/\s+/g, " ");
      if (prelude.startsWith("@")) { stack.push(prelude); continue; }
      let depth = 1;
      let body = "";
      let j = k + 1;
      for (; j < items.length && depth > 0; j++) {
        const t = items[j];
        if (t.type === "open") { depth++; body += t.value + "{"; }
        else if (t.type === "close") { depth--; if (depth > 0) body += "}"; }
        else if (t.type === "text" || t.type === "statement") body += t.value + ";";
      }
      k = j - 1;
      out.push({ prelude, context: [...stack], body, section, utilities });
      continue;
    }
    if (item.type === "close") stack.pop();
  }
  return out;
}

const utilityCategory: [RegExp, string][] = [
  [/^rh-display-/, "Display"],
  [/^rh-(flex|items|justify|self)-/, "Flex and alignment"],
  [/^rh-grid-/, "Grid"],
  [/^rh-margin/, "Margin"],
  [/^rh-padding/, "Padding"],
  [/^rh-gap/, "Gap"],
  [/^rh-(width|min-width|height)-/, "Sizing"],
  [/^rh-(position|overflow)-/, "Position and overflow"],
  [/^rh-border-color-/, "Border colors"],
  [/^rh-(border|radius)/, "Borders and radius"],
  [/^rh-color-/, "Text colors"],
  [/^rh-bg-/, "Background colors"],
  [/^rh-(text|font|truncate|whitespace)/, "Typography and text"],
  [/^rh-(surface|cursor)-/, "Surfaces and cursor"],
];

export function parsePatterns(css: string): PatternEntry[] {
  const classes = new Map<string, PatternEntry>();
  for (const block of blocks(css)) {
    const names = [...new Set(block.prelude.match(/\.rh-[\w-]+/g) ?? [])].map((n) => n.slice(1));
    for (const name of names) {
      if (!classes.has(name)) {
        const category = block.utilities
          ? (utilityCategory.find(([re]) => re.test(name)) ?? [null, block.section || "Utilities"])[1]
          : "Components";
        classes.set(name, { name: "." + name, category, kind: block.utilities ? "utility" : "component", rules: [] });
      }
      classes.get(name)!.rules.push({ selector: block.prelude, context: block.context, style: splitDeclarations(block.body) });
    }
  }
  return [...classes.values()];
}

function tokenTables(css: string) {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  for (const block of blocks(css)) {
    const decls = splitDeclarations(block.body);
    if (block.prelude === ":root") {
      for (const [k, v] of Object.entries(decls)) if (k.startsWith("--rh-")) light.set(k, v);
    } else if (block.prelude === ':root[data-theme="dark"]') {
      for (const [k, v] of Object.entries(decls)) if (k.startsWith("--rh-")) dark.set(k, v);
    }
  }
  for (const [k, v] of light) if (!dark.has(k)) dark.set(k, v);
  return { light, dark };
}

function resolve(value: string, table: Map<string, string>, depth = 0): string {
  const m = /^var\((--rh-[\w-]+)\)$/.exec(value.trim());
  if (!m || depth > 8 || !table.has(m[1])) return value.trim();
  return resolve(table.get(m[1])!, table, depth + 1);
}

const semanticFallback: [string, string, string, string][] = [
  ["paper", "--rh-paper", "Surface", "Page canvas"],
  ["surface", "--rh-surface", "Surface", "Cards and panels"],
  ["stone", "--rh-stone", "Surface", "Raised neutral surface"],
  ["stone-hover", "--rh-stone-hover", "Surface", "Subtle neutral fill"],
  ["line", "--rh-line", "Border", "Default borders and dividers"],
  ["line-strong", "--rh-line-strong", "Border", "Emphasized borders"],
  ["ink", "--rh-ink", "Text", "Primary text"],
  ["ink-soft", "--rh-ink-soft", "Text", "Secondary text"],
  ["muted", "--rh-muted", "Text", "Muted text"],
  ["accent", "--rh-accent", "Accent", "Brand accent"],
  ["accent-hover", "--rh-accent-hover", "Accent", "Accent hover"],
  ["accent-deep", "--rh-accent-deep", "Accent", "Deep accent"],
  ["ok", "--rh-ok", "Status", "Success"],
  ["warn", "--rh-warn", "Status", "Warning"],
  ["contrast", "--rh-contrast", "Surface", "High-contrast surface"],
  ["contrast-fg", "--rh-contrast-fg", "Text", "Text on the high-contrast surface"],
  ["panel", "--rh-panel", "Surface", "Always-dark panels"],
  ["panel-raised", "--rh-panel-raised", "Surface", "Raised area in always-dark panels"],
  ["panel-line", "--rh-panel-line", "Border", "Borders in always-dark panels"],
  ["panel-fg", "--rh-panel-fg", "Text", "Text in always-dark panels"],
  ["panel-muted", "--rh-panel-muted", "Text", "Muted text in always-dark panels"],
  ["panel-faint", "--rh-panel-faint", "Text", "Faint text in always-dark panels"],
];

export function parseColors(tokensCss: string, colorsJson: string | null, patterns: PatternEntry[]): ColorEntry[] {
  const { light, dark } = tokenTables(tokensCss);
  const names = new Set(patterns.map((p) => p.name));
  const classesFor = (name: string) => ({
    text: names.has(".rh-color-" + name) ? "rh-color-" + name : "",
    background: names.has(".rh-bg-" + name) ? "rh-bg-" + name : "",
    border: names.has(".rh-border-color-" + name) ? "rh-border-color-" + name : "",
  });
  if (colorsJson) {
    try {
      const parsed = JSON.parse(colorsJson) as unknown;
      if (isObject(parsed) && Array.isArray(parsed.colors)) {
        const catalog = parseCatalog({
          format: "repohive.reference-catalog.v1", categories: [], patterns: [{ name: ".rh-x", category: "", kind: "utility", rules: [] }],
          colors: parsed.colors.map((c) => isObject(c) ? { classes: classesFor(String(c.name)), ...c } : c),
        });
        if (catalog?.colors.length) return catalog.colors;
      }
    } catch { /* fall through to token variables */ }
  }
  return semanticFallback.filter(([, variable]) => light.has(variable)).map(([name, variable, category, usage]) => ({
    name, variable, category, usage,
    light: resolve("var(" + variable + ")", light),
    dark: resolve("var(" + variable + ")", dark),
    classes: classesFor(name),
  }));
}

async function readInstalled(specifier: string): Promise<string | null> {
  try {
    const { createRequire } = await import("node:module");
    const { readFile } = await import("node:fs/promises");
    const require = createRequire(process.cwd() + "/package.json");
    return await readFile(/* turbopackIgnore: true */ require.resolve(specifier), "utf8");
  } catch {
    return null;
  }
}

async function installedCatalog(): Promise<ReferenceCatalog | null> {
  const [patternsCss, tokensCss, colorsJson] = await Promise.all([
    readInstalled("@repohive/styles/patterns.css"),
    readInstalled("@repohive/tokens/tokens.css"),
    readInstalled("@repohive/tokens/colors.json"),
  ]);
  if (!patternsCss) return null;
  const patterns = parsePatterns(patternsCss);
  if (!patterns.length) return null;
  const categories: string[] = [];
  for (const p of patterns) if (!categories.includes(p.category)) categories.push(p.category);
  return {
    source: "installed",
    categories,
    patterns,
    colors: parseColors(tokensCss ?? "", colorsJson, patterns),
    css: { tokens: tokensCss ?? "", patterns: patternsCss },
  };
}

export async function loadReferenceCatalog(): Promise<ReferenceCatalog | null> {
  return (await publishedCatalog()) ?? (await installedCatalog());
}
