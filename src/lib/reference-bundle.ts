import "server-only";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, realpath } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const STORYBOOK_MOUNT = "/reference/uic/book/";
export const STORYBOOK_ENTRY = STORYBOOK_MOUNT + "index.html";

const format = "repohive.storybook-static.v1";
const repo = "repohive/libs";
const validSegment = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/u;
const hex40 = /^[a-f0-9]{40}$/u;
const hex64 = /^[a-f0-9]{64}$/u;
const maxManifest = 1024 * 1024;
const maxFile = 32 * 1024 * 1024;
const maxCombined = 128 * 1024 * 1024;

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".cjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".eot": "application/vnd.ms-fontobject",
};

type RecordEntry = { size: number; sha256: string };
type Bundle = { files: ReadonlyMap<string, RecordEntry>; site: string };
type Asset = { bytes: Buffer; contentType: string; scriptHashes: string[] };

function pathAllowed(path: string): boolean {
  return path.length <= 512 && path.split("/").every((part) => validSegment.test(part) && !part.endsWith("."));
}

function mimeType(file: string): string | undefined {
  return types[extname(file).toLowerCase()];
}

function containedBy(parent: string, child: string): boolean {
  const name = relative(parent, child);
  return name === "" || (!name.startsWith(".." + sep) && name !== ".." && !isAbsolute(name));
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function readBounded(file: string, limit: number): Promise<Buffer> {
  if (await realpath(file) !== file) throw new Error("Bundle input is not canonical.");
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error("Invalid bundle file.");
    const result = Buffer.alloc(stat.size + 1);
    let at = 0;
    while (at < result.length) {
      const { bytesRead } = await handle.read(result, at, result.length - at, at);
      if (bytesRead === 0) break;
      at += bytesRead;
    }
    if (at !== stat.size) throw new Error("Bundle file changed.");
    return result.subarray(0, at);
  } finally {
    await handle.close();
  }
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

async function loadBundle(): Promise<Bundle | null> {
  let directory = process.env.REPOHIVE_REFERENCE_STORYBOOK_ROOT ?? "";
  let manifestSha = process.env.REPOHIVE_REFERENCE_MANIFEST_SHA256 ?? "";
  let commit = process.env.REPOHIVE_REFERENCE_SOURCE_COMMIT ?? "";
  let tree = process.env.REPOHIVE_REFERENCE_SOURCE_TREE ?? "";
  const releases = process.env.REPOHIVE_REFERENCE_RELEASES;
  if (releases) {
    // Read one atomic receipt per request from the publisher's read-only volume.
    if (!isAbsolute(releases) || resolve(releases) !== releases) return null;
    const active = asObject(JSON.parse((await readBounded(join(releases, "current.json"), 4096)).toString("utf8")));
    if (typeof active?.digest !== "string" || !hex64.test(active.digest) ||
        typeof active.commit !== "string" || typeof active.tree !== "string") return null;
    manifestSha = active.digest;
    commit = active.commit;
    tree = active.tree;
    directory = join(releases, manifestSha);
  }
  // This read-only runtime mount must stay outside the standalone build.
  if (!isAbsolute(directory) || resolve(/* turbopackIgnore: true */ directory) !== directory || !hex64.test(manifestSha) ||
      !hex40.test(commit) || !hex40.test(tree)) return null;
  const root = await realpath(/* turbopackIgnore: true */ directory);
  const app = await realpath(process.cwd());
  if (root !== directory || containedBy(root, app) || containedBy(app, root)) return null;
  const site = join(root, "site");
  const siteStat = await lstat(site);
  if (!siteStat.isDirectory() || siteStat.isSymbolicLink()) return null;

  const bytes = await readBounded(join(root, "manifest.json"), maxManifest);
  if (sha256(bytes) !== manifestSha) return null;
  const manifest = asObject(JSON.parse(bytes.toString("utf-8")));
  const source = asObject(manifest?.source);
  if (manifest?.format !== format || manifest.basePath !== STORYBOOK_MOUNT || manifest.entry !== "index.html" ||
      source?.repository !== repo || source.commit !== commit || source.tree !== tree ||
      !Array.isArray(manifest.files) || manifest.files.length > 2048) return null;
  const files = new Map<string, RecordEntry>();
  let previous = "";
  let total = 0;
  for (const value of manifest.files as unknown[]) {
    const item = asObject(value);
    if (!item || typeof item.path !== "string" || !pathAllowed(item.path) || !mimeType(item.path) ||
        item.path <= previous || typeof item.size !== "number" || !Number.isSafeInteger(item.size) ||
        item.size < 0 || item.size > maxFile || typeof item.sha256 !== "string" || !hex64.test(item.sha256)) {
      return null;
    }
    total += item.size;
    if (total > maxCombined) return null;
    files.set(item.path, { size: item.size, sha256: item.sha256 });
    previous = item.path;
  }
  if (!["index.html", "iframe.html", "index.json"].every((name) => files.has(name))) return null;
  return { site, files };
}

// No authorization state or public asset URL is cached. The mount is private,
// immutable and read-only; manifest and selected file are still reverified.
export async function referenceBundle(): Promise<Bundle | null> {
  try {
    return await loadBundle();
  } catch {
    return null;
  }
}

export async function referenceAsset(bundle: Bundle, path: string): Promise<Asset | null> {
  if (!pathAllowed(path)) return null;
  const allowed = bundle.files.get(path);
  const contentType = mimeType(path);
  if (!allowed || !contentType) return null;
  try {
    const bytes = await readBounded(join(bundle.site, path), allowed.size);
    if (bytes.length !== allowed.size || sha256(bytes) !== allowed.sha256) return null;
    // Content is from the pinned build only. Permit its inline bootstraps by
    // hash, not unsafe-inline or unsafe-eval. Runtime CSP tests still required.
    const scriptHashes = contentType.startsWith("text/html")
      ? [...bytes.toString("utf-8").replace(/\r\n?/gu, "\n").matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/giu)]
        .map((match) => "'sha256-" + createHash("sha256").update(match[1], "utf-8").digest("base64") + "'")
      : [];
    return { bytes, contentType, scriptHashes: [...new Set(scriptHashes)] };
  } catch {
    return null;
  }
}
