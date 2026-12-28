import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { createServer as createHttpsServer, request as httpsRequest } from "node:https";
import { tmpdir } from "node:os";
import { checkServerIdentity } from "node:tls";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const tenant = "f28fca9e-3c59-4b19-91d6-a20e164929a8";
const projection = "/api/v1/auth/session";
const profile = "/api/v1/auth/me";
const person = {
  access_token: null,
  tenant: { id: tenant },
  user: { id: "1b71a4db-e4d8-4a11-a4d6-87a0aea3ff01" },
};
const cookie = "repohive_session=rs_" + tenant.replaceAll("-", "") + "_" + "Q".repeat(43);

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

async function close(server) {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
}

async function startPlatform(env) {
  const reservation = createServer();
  const port = await listen(reservation);
  await close(reservation);
  const child = spawn(process.execPath, ["server.js"], {
    cwd: fileURLToPath(new URL("../.next/standalone/", import.meta.url)),
    env: { ...process.env, ...env, HOSTNAME: "127.0.0.1", PORT: String(port),
      REPOHIVE_REFERENCE_ORIGIN: "", NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  let startError;
  const append = (chunk) => { log = (log + chunk.toString()).slice(-5000); };
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  child.once("error", (error) => { startError = error; });
  const diagnostics = () => log.replace(/rs_[a-f0-9]{32}_[A-Za-z0-9_-]{43}/gu, "[fixture cookie]");
  const stop = async () => {
    if (startError || child.exitCode !== null || child.signalCode !== null) return;
    const stopped = once(child, "exit");
    child.kill();
    const complete = await Promise.race([stopped.then(() => true), delay(1500, false, { ref: false })]);
    if (!complete) {
      child.kill("SIGKILL");
      await stopped;
    }
  };
  try {
    const deadline = Date.now() + 12_000;
    do {
      if (startError || child.exitCode !== null) break;
      const response = await fetch("http://127.0.0.1:" + port + "/", {
        redirect: "manual", signal: AbortSignal.timeout(1200),
      }).catch(() => null);
      if (response) {
        await response.body?.cancel();
        return { port, stop, diagnostics };
      }
      await delay(150);
    } while (Date.now() < deadline);
    throw new Error("Synthetic Platform did not start. " + (startError?.message ?? "") + diagnostics());
  } catch (error) {
    await stop();
    throw error;
  }
}

function probe(origin, cert, path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const target = new URL(path, origin);
    const request = httpsRequest(target, {
      method, headers, ca: cert, rejectUnauthorized: true, agent: false, timeout: 5000,
      servername: "",
      // HTTP Host variations don't alter the loopback TLS peer's identity.
      checkServerIdentity: (_hostname, certificate) => checkServerIdentity(target.hostname, certificate),
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (part) => { body += part; });
      response.on("error", reject);
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body }));
    });
    request.on("error", reject);
    request.on("timeout", () => request.destroy(new Error("Synthetic HTTPS probe timed out.")));
    request.end();
  });
}

function assertWorkspaceRedirect(result, origin) {
  assert.equal(result.status, 307);
  assert.ok(result.headers.location);
  assert.equal(new URL(result.headers.location, origin).href, origin + "/dashboard");
  assert.match(result.headers["cache-control"] ?? "", /\bprivate\b/u);
  assert.match(result.headers["cache-control"] ?? "", /\bno-store\b/u);
  assert.equal(result.headers["set-cookie"], undefined);
}

test("exact Platform entry shortcuts behind a trusted local HTTPS proxy", { timeout: 70_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "repohive-platform-https-fixture-"));
  const observed = [];
  let state = "verified";
  let disabled;
  let enabled;
  let upstreamPort;
  let proxy;
  const core = createServer((r, response) => {
    observed.push({ path: r.url, cookie: r.headers.cookie, bearer: r.headers.authorization });
    if (![projection, profile].includes(r.url) || r.headers.cookie !== cookie || state === "revoked") {
      response.writeHead(401).end();
    } else if (state === "unavailable") {
      response.writeHead(503).end();
    } else {
      const identity = state === "service"
        ? { ...person, user: { id: "00000000-0000-0000-0000-000000000000" } }
        : state === "wrong-tenant" ? { ...person, tenant: { id: person.user.id } } : person;
      const result = r.url === projection
        ? { user_id: identity.user.id, tenant_id: identity.tenant.id }
        : state === "operator" ? { ...identity, is_admin: true } : identity;
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(result));
    }
  });
  try {
    const keyPath = join(dir, "fixture.key");
    const certPath = join(dir, "fixture.crt");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
      "-keyout", keyPath, "-out", certPath], { stdio: "ignore", timeout: 10_000 });
    const [key, cert] = await Promise.all([readFile(keyPath), readFile(certPath)]);
    proxy = createHttpsServer({ key, cert }, (r, response) => {
      if (!upstreamPort) return response.writeHead(503).end();
      // The trusted fixture proxy overwrites authority forwarding just as a
      // TLS terminator would, and can only reach this fixture's loopback app.
      const upstream = httpRequest({
        hostname: "127.0.0.1", port: upstreamPort, path: r.url, method: r.method, agent: false,
        headers: { ...r.headers, "x-forwarded-proto": "https", "x-forwarded-host": r.headers.host },
      }, (incoming) => {
        response.writeHead(incoming.statusCode, incoming.headers);
        incoming.pipe(response);
      });
      upstream.on("error", () => { if (!response.headersSent) response.writeHead(502); response.end(); });
      r.pipe(upstream);
    });
    const origin = "https://127.0.0.1:" + await listen(proxy);
    const settings = { API_INTERNAL_URL: "http://127.0.0.1:" + await listen(core) };
    const navigation = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
    const credentials = { Cookie: cookie, Authorization: "Bearer fixture-not-forwarded" };
    const signedIn = { ...navigation, ...credentials };

    // Server-side entry redirects no longer depend on an opt-in origin.
    disabled = await startPlatform({ ...settings, REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN: "" });
    upstreamPort = disabled.port;
    assertWorkspaceRedirect(await probe(origin, cert, "/login", { headers: signedIn }), origin);
    assert.equal(observed.length, 1);
    await disabled.stop();

    enabled = await startPlatform({ ...settings, REPOHIVE_PLATFORM_AUTH_ENTRY_ORIGIN: origin });
    upstreamPort = enabled.port;

    const elapsed = [];
    for (const path of ["/login", "/signup"]) {
      for (const method of ["GET", "HEAD"]) {
        const start = performance.now();
        const result = await probe(origin, cert, path + "?campaign=fixture", { method, headers: signedIn });
        elapsed.push(Math.round(performance.now() - start));
        assertWorkspaceRedirect(result, origin);
        if (method === "HEAD") assert.equal(result.body, "");
      }
    }
    assert.equal(observed.length, 5);
    for (const hit of observed) assert.deepEqual(hit, { path: projection, cookie, bearer: undefined });
    console.log("Synthetic HTTPS entry requests", elapsed.length, "lookups", observed.length,
      "round-trip times (ms)", elapsed);

    // A verified session leaves the forms on the server and honors a validated return.
    for (const [path, destination] of [
      ["/login?r=%2Fdashboard%2Fruns", "/dashboard/runs"],
      ["/login?r=%2Freference%2Fuic", "/reference/uic"],
      ["/login?next=%2Fsetup", "/setup"],
      ["/login?error=retry", "/dashboard"],
      ["/login?r=", "/dashboard"],
      ["/signup?r=%2Fdashboard%2Frepos", "/dashboard/repos"],
      ["/login?r=%2F%2Fevil.test", "/dashboard"],
      ["/login?redirect=false", "/dashboard"],
      ["/signup?redirect=true&redirect=false", "/dashboard"],
    ]) {
      const result = await probe(origin, cert, path, { headers: signedIn });
      assert.equal(result.status, 307, path);
      assert.equal(new URL(result.headers.location, origin).href, origin + destination, path);
    }
    // Logged-out protected pages redirect on the server with the encoded return path.
    for (const [path, r] of [
      ["/dashboard", "/dashboard"],
      ["/dashboard/settings?tab=github", "/dashboard/settings?tab=github"],
      ["/dashboard/runs/id-2?q=a%2Bb", "/dashboard/runs/id-2?q=a%2Bb"],
      ["/setup", "/setup"],
    ]) {
      for (const headers of [{}, { Cookie: "repohive_session=garbage" }]) {
        const result = await probe(origin, cert, path, { headers });
        assert.equal(result.status, 307, path);
        const location = new URL(result.headers.location, origin);
        assert.equal(location.origin, origin, path);
        assert.equal(location.pathname, "/login", path);
        assert.deepEqual([...location.searchParams], [["r", r]], path);
        assert.match(result.headers["cache-control"] ?? "", /no-store/u);
      }
      const signed = await probe(origin, cert, path, { headers: signedIn });
      assert.equal(signed.status, 200, "verified " + path);
    }
    state = "revoked";
    const revoked = await probe(origin, cert, "/dashboard", { headers: { Cookie: cookie } });
    assert.equal(revoked.status, 307, "revoked");
    assert.equal((await probe(origin, cert, "/login?r=%2Fdashboard", { headers: signedIn })).status, 200, "revoked login stays");
    state = "unavailable";
    assert.equal((await probe(origin, cert, "/dashboard", { headers: { Cookie: cookie } })).status, 200, "unavailable falls back");
    state = "verified";
    for (const [label, headers] of [
      ["unmarked legacy client", credentials],
      ["Next prefetch header hidden by the adapter", { ...credentials, "next-router-prefetch": "1" }],
      ["browser Next prefetch", { ...credentials, "next-router-prefetch": "1", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }],
      ["browser fetch", { ...credentials, "sec-fetch-mode": "same-origin", "sec-fetch-dest": "empty" }],
      ["prefetch purpose", { ...signedIn, purpose: "prefetch" }],
      ["prerender purpose", { ...signedIn, "sec-purpose": "prefetch;prerender" }],
      ["iframe navigation", { ...signedIn, "sec-fetch-dest": "iframe" }],
    ]) {
      assertWorkspaceRedirect(await probe(origin, cert, "/login", { headers }), origin);
    }

    // Next can normalize an incomplete Flight request to this same page's
    // _rsc URL. It must not issue our dashboard redirect or call Core.
    const flight = await probe(origin, cert, "/login", { headers: {
      ...credentials, rsc: "1", "next-router-prefetch": "1",
      "sec-fetch-mode": "cors", "sec-fetch-dest": "empty",
    } });
    if (flight.headers.location) {
      const target = new URL(flight.headers.location, origin);
      assert.equal(flight.status, 307);
      assert.equal(target.origin, origin);
      // A verified session may be sent on to the dashboard by middleware.
      assert.ok(["/login", "/dashboard"].includes(target.pathname), target.pathname);
    } else {
      assert.ok(flight.status < 400, "The framework must be able to serve the Flight request.");
    }
    const wrongHost = await probe(origin, cert, "/login", {
      headers: { ...signedIn, Host: "not-the-configured-platform.fixture" },
    });
    // Redirects stay on the requesting host and only use application paths.
    assert.equal(wrongHost.status, 307);
    assert.equal(new URL(wrongHost.headers.location).pathname, "/dashboard");
    const admin = await probe(origin, cert, "/login", { headers: { Host: "admin.fixture" } });
    assert.equal(admin.status, 200);
    assert.match(admin.body, /RepoHive Super-Admin/u);
    const beforeAnonymous = observed.length;

    for (const headers of [{}, { Authorization: "Bearer fixture-only" }, { Cookie: cookie + "; " + cookie }]) {
      const result = await probe(origin, cert, "/login", { headers: { ...navigation, ...headers } });
      assert.equal(result.status, 200);
      assert.equal(result.headers.location, undefined);
    }
    assert.equal(observed.length, beforeAnonymous, "Anonymous login visits must not call Core.");
    for (state of ["revoked", "unavailable", "service", "wrong-tenant"]) {
      const result = await probe(origin, cert, "/login", { headers: signedIn });
      assert.equal(result.status, 200, state);
      assert.equal(result.headers.location, undefined, state);
      assert.match(result.headers["cache-control"] ?? "", /\bno-store\b/u);
    }

    state = "verified";
    const adminHeaders = { ...signedIn, Host: "admin.fixture" };
    const adminLocation = (result) => new URL(result.headers.location, "https://admin.fixture");
    // A signed-in workspace member is not an operator: root console paths are denied.
    for (const method of ["GET", "HEAD"]) {
      for (const path of ["/", "/runs", "/tenants"]) {
        const denied = await probe(origin, cert, path, { method, headers: adminHeaders });
        assert.equal(denied.status, 307, `member ${method} ${path}`);
        assert.equal(adminLocation(denied).href, "https://admin.fixture/login?error=forbidden", `member ${method} ${path}`);
        assert.equal(denied.headers["set-cookie"], undefined);
        assert.match(denied.headers["cache-control"] ?? "", /no-store/u);
      }
      const login = await probe(origin, cert, "/login?error=forbidden", { method, headers: adminHeaders });
      assert.equal(login.status, 403);
      assert.equal(login.headers.location, undefined);
      assert.equal(login.headers["set-cookie"], undefined);
      // A later visit to the workspace with the same cookie must still work.
      assertWorkspaceRedirect(await probe(origin, cert, "/login", { method, headers: signedIn }), origin);
    }
    for (const hit of observed) {
      assert.equal(hit.cookie, cookie);
      assert.equal(hit.bearer, undefined);
      assert.ok([profile, projection].includes(hit.path));
    }
    state = "unavailable";
    const offline = await probe(origin, cert, "/", { headers: adminHeaders });
    assert.equal(offline.status, 503);
    assert.equal(offline.headers["set-cookie"], undefined);

    // The admin console is served at root paths on admin.* hosts only.
    // /admin is not served on any host and is never redirected.
    for (const host of [undefined, "platform.fixture", "admin.fixture"]) {
      for (const path of ["/admin", "/admin/tenants", "/admin/runs"]) {
        for (const method of ["GET", "HEAD"]) {
          for (const credentials of [{}, signedIn]) {
            const headers = { ...credentials, ...(host ? { Host: host } : {}) };
            const gone = await probe(origin, cert, path, { method, headers });
            assert.equal(gone.status, 404, `${host ?? "default"} ${method} ${path}`);
            assert.equal(gone.headers.location, undefined, `${host ?? "default"} ${method} ${path}`);
          }
        }
      }
    }

    // Signed-out visits to root console paths go to operator sign-in with the root return path.
    state = "verified";
    for (const [path, r] of [["/", "/"], ["/runs", "/runs"], ["/tenants", "/tenants"], ["/audit", "/audit"]]) {
      const result = await probe(origin, cert, path, { headers: { ...navigation, Host: "admin.fixture" } });
      assert.equal(result.status, 307, path);
      const location = adminLocation(result);
      assert.equal(location.pathname, "/login", path);
      assert.deepEqual([...location.searchParams], [["r", r]], path);
    }
    const signup = await probe(origin, cert, "/signup", { headers: { Host: "admin.fixture" } });
    assert.equal(signup.status, 307);
    assert.equal(adminLocation(signup).pathname, "/login");

    // Operators get the console at /, /runs, /tenants, /contacts and /audit.
    state = "operator";
    // The admin layout is a client component, so the server HTML carries the
    // session placeholder; the Flight payload names the rewritten admin segment.
    for (const [path, segment] of [["/", ""], ["/runs", "runs"], ["/tenants", "tenants"], ["/contacts", "contacts"], ["/audit", "audit"], ["/tenants/abc", "tenants"]]) {
      const result = await probe(origin, cert, path, { headers: adminHeaders });
      assert.equal(result.status, 200, "operator " + path);
      assert.doesNotMatch(result.body, /RepoHive Super-Admin/u, "operator " + path);
      assert.ok(result.body.includes('\\"s\\":\\"admin\\"'), "operator " + path + " renders the admin segment");
      if (segment) assert.ok(result.body.includes('\\"s\\":\\"' + segment + '\\"'), "operator " + path + " renders " + segment);
      assert.match(result.headers["x-robots-tag"] ?? "", /noindex/u);
    }
    for (const [path, destination] of [
      ["/login", "/"],
      ["/login?r=%2Fruns", "/runs"],
      ["/login?r=%2Ftenants%2Fabc", "/tenants/abc"],
      ["/login?r=%2Fadmin", "/"],
      ["/login?r=%2F%2Fevil.test", "/"],
      ["/login?r=%2Fdashboard", "/"],
    ]) {
      const result = await probe(origin, cert, path, { headers: adminHeaders });
      assert.equal(result.status, 307, "operator " + path);
      assert.equal(adminLocation(result).pathname + adminLocation(result).search, destination, "operator " + path);
    }
    state = "verified";
  } catch (error) {
    for (const fixture of [enabled, disabled]) {
      const log = fixture?.diagnostics();
      if (log) t.diagnostic("Bounded synthetic fixture output:\n" + log);
    }
    throw error;
  } finally {
    await enabled?.stop();
    await disabled?.stop();
    await close(proxy);
    await close(core);
    await rm(dir, { recursive: true, force: true });
  }
});
