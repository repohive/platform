import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const mount = "/reference/uic/book/";
const tenant = "f28fca9e-3c59-4b19-91d6-a20e164929a8";
const user = "1b71a4db-e4d8-4a11-a4d6-87a0aea3ff01";
const zero = "00000000-0000-0000-0000-000000000000";
const cookieName = "repohive_session";
const cookie = (suffix = "R") => cookieName + "=rs_" + tenant.replaceAll("-", "") + "_" + suffix.repeat(43);
const source = { repository: "repohive/libs", commit: "a".repeat(40), tree: "b".repeat(40) };
const testFiles = {
  "assets/pilot.js": 'document.documentElement.dataset.referenceFixture = "ready";',
  "iframe.html": "<!doctype html><title>Fixture preview</title>",
  "index.html": '<!doctype html><title>S0 fixture</title><script>window.refFixture=1;</script><script src="./assets/pilot.js"></script>',
  "index.json": '{"entries":{}}',
};
const hash = (value) => createHash("sha256").update(value).digest("hex");

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

const followNoRedirect = (url, headers = {}, method = "GET") =>
  fetch(url, { redirect: "manual", headers, method, signal: AbortSignal.timeout(5500) });

function privateResponse(response) {
  assert.match(response.headers.get("cache-control") ?? "", /\bprivate\b/u);
  assert.match(response.headers.get("cache-control") ?? "", /\bno-store\b/u);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
  assert.match(response.headers.get("x-robots-tag") ?? "", /\bnoindex\b/u);
  assert.equal(response.headers.get("set-cookie"), null);
}

function referenceRedirect(response, origin, pathname, query = []) {
  assert.equal(response.status, 307);
  privateResponse(response);
  const location = response.headers.get("location");
  assert.ok(location, "Expected a server Location header.");
  const target = new URL(location, origin);
  assert.equal(target.origin, origin);
  assert.equal(target.pathname, pathname);
  assert.equal(target.username, "");
  assert.equal(target.password, "");
  assert.equal(target.hash, "");
  assert.deepEqual([...target.searchParams], query);
}

async function verifyAsset(origin, path, code, credentials = {}, method = "GET") {
  const response = await followNoRedirect(origin + path, credentials, method);
  assert.equal(response.status, code, path);
  privateResponse(response);
  const text = await response.text();
  if (code !== 200 || method === "HEAD") assert.equal(text, "");
  return { headers: response.headers, text };
}

async function runPlatform(env, enable = false) {
  const reservation = createServer();
  const port = await listen(reservation);
  await new Promise((resolve) => reservation.close(resolve));
  const origin = "http://127.0.0.1:" + port;
  const cwd = fileURLToPath(new URL("../.next/standalone/", import.meta.url));
  const child = spawn(process.execPath, ["server.js"], {
    cwd,
    env: { ...process.env, ...env, HOSTNAME: "127.0.0.1", PORT: String(port),
      REPOHIVE_REFERENCE_ORIGIN: enable ? origin : "", REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN: "",
      NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let diagnostics = "";
  const record = (chunk) => { diagnostics = (diagnostics + chunk.toString()).slice(-8000); };
  const safeDiagnostics = () => diagnostics.replace(/rs_[a-f0-9]{32}_[A-Za-z0-9_-]{43}/gu, "[fixture cookie]");
  child.stdout.on("data", record);
  child.stderr.on("data", record);
  let spawnError;
  child.once("error", (error) => { spawnError = error; });
  const stop = async () => {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exit = once(child, "exit");
    child.kill();
    await exit;
  };
  try {
    const deadline = Date.now() + 15_000;
    do {
      if (spawnError || child.exitCode !== null) break;
      const response = await followNoRedirect(origin).catch(() => null);
      if (response) {
        await response.body?.cancel();
        return { origin, stop, diagnostics: safeDiagnostics };
      }
      await delay(200);
    } while (Date.now() < deadline);
    throw new Error("Standalone S0 fixture did not start. " + (spawnError?.message ?? "") + safeDiagnostics());
  } catch (error) {
    if (!spawnError) await stop();
    throw error;
  }
}

test("exact protected Platform reference entry and private bundle", { timeout: 60_000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "repohive-reference-fixture-"));
  let coreMode = "healthy";
  const coreRequests = [];
  const core = createServer((request, response) => {
    const received = request.headers.cookie;
    coreRequests.push({ path: request.url, received, bearer: request.headers.authorization });
    if (request.url !== "/api/v1/auth/session") {
      response.writeHead(404).end();
      return;
    }
    if (coreMode === "unavailable") {
      response.writeHead(503).end();
      return;
    }
    if (coreMode === "revoked" || ![cookie(), cookie("S"), cookie("T")].includes(received)) {
      response.writeHead(401).end();
      return;
    }
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
      user_id: received === cookie("S") ? zero : user,
      tenant_id: received === cookie("T") ? user : tenant,
    }));
  });
  let enabled;
  let disabled;
  try {
    await mkdir(join(root, "site", "assets"), { recursive: true });
    for (const [name, content] of Object.entries(testFiles)) {
      await writeFile(join(root, "site", name), content);
    }
    const decoy = "A file on the mount is not an approved asset.";
    await writeFile(join(root, "site", "unlisted.css"), decoy);
    const manifest = JSON.stringify({
      format: "repohive.storybook-static.v1", basePath: mount, entry: "index.html", source,
      files: Object.keys(testFiles).sort().map((path) => ({
        path, size: Buffer.byteLength(testFiles[path]), sha256: hash(testFiles[path]),
      })),
    });
    await writeFile(join(root, "manifest.json"), manifest);

    const settings = {
      API_INTERNAL_URL: "http://127.0.0.1:" + await listen(core),
      REPOHIVE_REFERENCE_STORYBOOK_ROOT: root,
      REPOHIVE_REFERENCE_MANIFEST_SHA256: hash(manifest),
      REPOHIVE_REFERENCE_SOURCE_COMMIT: source.commit,
      REPOHIVE_REFERENCE_SOURCE_TREE: source.tree,
    };
    disabled = await runPlatform(settings);
    await verifyAsset(disabled.origin, mount + "index.html", 404, { Cookie: cookie() });
    assert.equal(coreRequests.length, 0);

    enabled = await runPlatform(settings, true);
    const { origin } = enabled;
    const js = mount + "assets/pilot.js";

    for (const entry of ["/reference", "/reference/uic", "/reference/style", "/reference/pattern"]) {
      const anonymous = await followNoRedirect(origin + entry);
      referenceRedirect(anonymous, origin, "/login", [["r", entry]]);
      // Next may return its same-origin redirect target as a short plain-text body.
      // The protected page must never have been rendered in either case.
      const body = await anonymous.text();
      const target = "/login?r=" + encodeURIComponent(entry);
      assert.ok(body === "" || body === target || body === origin + target,
        "Anonymous navigation must not return protected page content.");
    }

    for (const path of [mount + "index.html", mount + "iframe.html", mount + "index.json", js]) {
      await verifyAsset(origin, path, 401);
    }
    await verifyAsset(origin, js, 401, {}, "HEAD");
    await verifyAsset(origin, js, 401, { Authorization: "Bearer fixture-only" });
    await verifyAsset(origin, js, 404, { Cookie: cookie(), Origin: "https://unrelated.invalid",
      "Sec-Fetch-Site": "cross-site" });
    await verifyAsset(origin, js, 401, { Cookie: cookie() + "; " + cookie("S") });
    assert.equal(coreRequests.length, 0, "Unauthenticated or foreign direct requests do not reach Core.");

    for (const suffix of ["S", "T", "B"]) await verifyAsset(origin, js, 401, { Cookie: cookie(suffix) });
    const valid = { Cookie: cookie() };
    const partial = { Cookie: "unrelated=not-forwarded; " + cookie(), Authorization: "Bearer not-forwarded" };
    const manager = await verifyAsset(origin, mount + "index.html", 200, partial);
    assert.equal(manager.text, testFiles["index.html"]);
    assert.equal(manager.headers.get("x-frame-options"), "SAMEORIGIN");
    assert.match(manager.headers.get("content-security-policy") ?? "", /frame-ancestors 'self'/u);
    assert.ok(manager.headers.get("content-security-policy").includes(
      "'sha256-" + createHash("sha256").update("window.refFixture=1;").digest("base64") + "'"));
    assert.deepEqual(coreRequests.at(-1), { path: "/api/v1/auth/session", received: cookie(), bearer: undefined });
    const expectedScript = testFiles["assets/pilot.js"];
    const servedScript = await verifyAsset(origin, js, 200, valid);
    assert.equal(servedScript.text, expectedScript);
    const head = await verifyAsset(origin, js, 200, valid, "HEAD");
    assert.equal(head.headers.get("content-type"), servedScript.headers.get("content-type"));
    // HEAD has no body; the HTTP transport may omit representation length.
    const length = head.headers.get("content-length");
    if (length !== null) assert.equal(length, String(Buffer.byteLength(expectedScript)));
    assert.equal((await verifyAsset(origin, mount + "unlisted.css", 404, valid)).text, "");
    await verifyAsset(origin, js, 405, valid, "OPTIONS");

    const uic = await followNoRedirect(origin + "/reference/uic", valid);
    assert.equal(uic.status, 200);
    privateResponse(uic);
    assert.match(await uic.text(), /<iframe\b[^>]*\bsrc="\/reference\/uic\/book\/index\.html"/u);
    const hub = await followNoRedirect(origin + "/reference", valid);
    assert.equal(hub.status, 200);
    privateResponse(hub);
    const hubHtml = await hub.text();
    assert.match(hubHtml, /<h1[^>]*>References<\/h1>/u);
    assert.match(hubHtml, /href="\/reference\/uic"/u);
    assert.match(hubHtml, /href="\/reference\/pattern"/u);
    const style = await followNoRedirect(origin + "/reference/style", valid);
    assert.equal(style.status, 307);
    privateResponse(style);
    assert.equal(new URL(style.headers.get("location"), origin).href, origin + "/reference/pattern?tab=colors");
    await style.body?.cancel();
    const colors = await followNoRedirect(origin + "/reference/pattern?tab=colors", valid);
    assert.equal(colors.status, 200);
    privateResponse(colors);
    const colorsHtml = await colors.text();
    assert.match(colorsHtml, /Color Scheme/u);
    assert.match(colorsHtml, /aria-label="Pattern library"/u);
    const pattern = await followNoRedirect(origin + "/reference/pattern", valid);
    assert.equal(pattern.status, 200);
    privateResponse(pattern);
    const patternHtml = await pattern.text();
    assert.match(patternHtml, /<h1[^>]*>Pattern<\/h1>/u);
    assert.match(patternHtml, /CSS classes/u);
    const returnToPattern = await followNoRedirect(origin + "/login?r=%2Freference%2Fpattern", valid);
    referenceRedirect(returnToPattern, origin, "/reference/pattern");
    await returnToPattern.body?.cancel();
    const alreadySignedIn = await followNoRedirect(origin + "/login?r=%2Freference%2Fstyle", valid);
    referenceRedirect(alreadySignedIn, origin, "/reference/style");
    await alreadySignedIn.body?.cancel();

    for (const alias of ["/storybook/index.html", "/_next/static/storybook/index.html"]) {
      const response = await followNoRedirect(origin + alias);
      assert.equal(response.status, 404);
      await response.body?.cancel();
    }

    // Authorization is rechecked after each earlier success.
    coreMode = "revoked";
    await verifyAsset(origin, js, 401, valid);
    coreMode = "unavailable";
    await verifyAsset(origin, js, 503, valid);
    coreMode = "healthy";
    await writeFile(join(root, "site", "assets", "pilot.js"), " ".repeat(Buffer.byteLength(testFiles["assets/pilot.js"])));
    await verifyAsset(origin, js, 404, valid);
    await writeFile(join(root, "manifest.json"), manifest + "\n");
    await verifyAsset(origin, mount + "index.html", 503, valid);
  } catch (error) {
    for (const [label, fixture] of [["enabled", enabled], ["disabled", disabled]]) {
      const output = fixture?.diagnostics();
      if (output) t.diagnostic("Synthetic " + label + " Platform process (bounded):\n" + output);
    }
    throw error;
  } finally {
    await enabled?.stop();
    await disabled?.stop();
    await new Promise((resolve) => core.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});
