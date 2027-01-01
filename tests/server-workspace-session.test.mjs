import assert from "node:assert/strict";
import test from "node:test";
import {
  createWorkspaceSessionResolver,
  isWorkspaceAuthEntry, isWorkspaceAuthRecovery, isWorkspaceDocumentCandidate,
  verifyCoreWorkspaceSession, workspaceOriginForHost,
} from "../src/lib/server-workspace-session.ts";

const core = "http://core.fixture:8000";
const cookie = "repohive_session=rs_" + "1".repeat(32) + "_" + "X".repeat(43);
const person = {
  access_token: null,
  user: { id: "11111111-1111-4111-8111-111111111111" },
  tenant: { id: "11111111-1111-1111-1111-111111111111" },
};
const identity = { user_id: person.user.id, tenant_id: person.tenant.id };

test("shortcut applies only to direct workspace form GET and HEAD routes", () => {
  for (const route of ["/login", "/signup"]) {
    assert.equal(isWorkspaceAuthEntry("GET", route), true);
    assert.equal(isWorkspaceAuthEntry("HEAD", route), true);
    assert.equal(isWorkspaceAuthEntry("POST", route), false);
  }
  for (const route of ["/", "/dashboard", "/setup", "/admin", "/login/extra", "/signup/extra", "/api/v1/auth/me"]) {
    assert.equal(isWorkspaceAuthEntry("GET", route), false);
  }
});

test("existing sign-in recovery, reference returns and an explicit redirect opt-out skip the shortcut", () => {
  const recovery = (path) => {
    const request = new URL(path, "https://platform.fixture");
    return isWorkspaceAuthRecovery(request.pathname, request.searchParams);
  };
  for (const path of [
    "/login?r=%2Fdashboard%2Fruns",
    "/login?r=%2Freference%2Fuic",
    "/login?r=",
    "/login?r=%2Fdashboard&r=%2Fdashboard%2Fsetup",
    "/login?%72=%ZZ",
    "/login?next=%2Fsetup",
    "/login?next",
    "/login?error=forbidden",
    "/login?error",
    "/login?error=temporary&error=",
    "/signup?r=%2Fdashboard",
    "/signup?next=%2Fsetup",
    "/login?redirect=false",
    "/signup?redirect=true&redirect=false",
  ]) assert.equal(recovery(path), true, path);
  for (const path of ["/login", "/login?ref=site", "/signup?plan=pro", "/dashboard?r=%2Fdashboard"]) {
    assert.equal(recovery(path), false, path);
  }
});

test("known Next fetch, prefetch and non-document requests do not use the shortcut", () => {
  const navigation = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  assert.equal(isWorkspaceDocumentCandidate(new Headers(navigation)), true);
  for (const incomplete of [{}, { "sec-fetch-mode": "navigate" }, { "sec-fetch-dest": "document" }]) {
    assert.equal(isWorkspaceDocumentCandidate(new Headers(incomplete)), false, JSON.stringify(incomplete));
  }
  for (const values of [
    { "sec-fetch-mode": "cors" },
    { "sec-fetch-dest": "empty" },
    { "sec-fetch-dest": "iframe" },
    { rsc: "1" },
    { "next-router-prefetch": "1" },
    { "next-router-segment-prefetch": "/login" },
    { "x-nextjs-data": "1" },
    { purpose: "prefetch" },
    { "sec-purpose": "prefetch;prerender" },
  ]) assert.equal(isWorkspaceDocumentCandidate(new Headers({ ...navigation, ...values })), false, JSON.stringify(values));
});

test("redirect authority requires an explicitly configured normal origin and exact Host", () => {
  assert.equal(workspaceOriginForHost(undefined, "platform.fixture"), null);
  assert.equal(workspaceOriginForHost("https://platform.fixture", "PLATFORM.fixture")?.origin, "https://platform.fixture");
  assert.equal(workspaceOriginForHost("http://127.0.0.1:23000", "127.0.0.1:23000")?.origin, "http://127.0.0.1:23000");
  for (const [configured, host] of [
    ["https://platform.fixture", "other.fixture"], ["https://admin.fixture", "admin.fixture"],
    ["http://platform.fixture", "platform.fixture"], ["https://platform.fixture/app", "platform.fixture"],
    ["https://user@platform.fixture", "platform.fixture"], ["https://platform.fixture", null],
  ]) assert.equal(workspaceOriginForHost(configured, host), null);
});

test("both consumers use configured, bounded Core verification and forward only the cookie", async () => {
  for (const scope of ["entry", "reference"]) {
    let calls = 0;
    assert.equal(await verifyCoreWorkspaceSession("theme=dark; " + cookie + "; sample=value", core, scope, async (url, init) => {
      calls += 1;
      assert.equal(String(url), core + "/api/v1/auth/session");
      assert.deepEqual(init.headers, { Accept: "application/json", Cookie: cookie });
      assert.equal(init.method, "GET");
      assert.equal(init.cache, "no-store");
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(init.signal.aborted, false);
      return Response.json(identity);
    }), "verified");
    assert.equal(calls, 1);
  }
});

test("missing, malformed and oversize cookies do not call Core", async () => {
  let calls = 0;
  for (const header of [null, "theme=dark", "repohive_session=bad",
    cookie + "; sample=" + "x".repeat(8192)]) {
    assert.equal(await verifyCoreWorkspaceSession(header, core, "entry", async () => {
      calls += 1;
      return Response.json(person);
    }), "anonymous");
  }
  assert.equal(calls, 0);
});

test("duplicate repohive_session cookies deduplicate identical values and prefer the valid session", async () => {
  const staleCookie = "repohive_session=rs_" + "1".repeat(32) + "_" + "Y".repeat(43);
  let dupCalls = 0;
  assert.equal(await verifyCoreWorkspaceSession(cookie + "; " + cookie, core, "entry", async () => {
    dupCalls += 1;
    return Response.json(identity);
  }), "verified");
  assert.equal(dupCalls, 1);

  const seen = [];
  assert.equal(await verifyCoreWorkspaceSession(staleCookie + "; " + cookie, core, "entry", async (_url, init) => {
    seen.push(init.headers.Cookie);
    if (init.headers.Cookie === staleCookie) return new Response(null, { status: 401 });
    return Response.json(identity);
  }), "verified");
  assert.deepEqual(seen, [staleCookie, cookie]);
});

test("Core distinguishes revocation, invalid identity and unavailable replies without retries", async () => {
  for (const [reply, expected] of [
    [() => new Response(null, { status: 401 }), "revoked"],
    [() => new Response(null, { status: 403 }), "revoked"],
    [() => new Response(null, { status: 503 }), "unavailable"],
    [() => new Response("not JSON", { headers: { "Content-Type": "application/json" } }), "unavailable"],
    [() => Response.json({ ...identity, user_id: "00000000-0000-0000-0000-000000000000" }), "anonymous"],
    [() => Response.json({ ...identity, tenant_id: "22222222-2222-2222-2222-222222222222" }), "anonymous"],
    [() => Response.json({ ...identity, tenant_id: "00000000-0000-0000-0000-000000000000" }), "anonymous"],
    [() => Response.json({ ...identity, access_token: "fixture" }), "anonymous"],
    [() => Response.json({ ...identity, padding: "X".repeat(1024) }), "unavailable"],
    [() => Response.json({ ...identity, tenant_id: null }), "anonymous"],
    [() => Response.json(person), "anonymous"],
    [() => { throw new DOMException("Synthetic deadline", "TimeoutError"); }, "unavailable"],
  ]) {
    let calls = 0;
    assert.equal(await verifyCoreWorkspaceSession(cookie, core, "entry", async () => {
      calls++;
      return reply();
    }), expected);
    assert.equal(calls, 1);
  }
});

test("only a missing route permits one backward-compatible check under the same deadline", async () => {
  const large = { ...person, padding: "X".repeat(70_000) };
  for (const [scope, body, expected] of [
    ["entry", person, "verified"], ["reference", large, "verified"], ["entry", large, "unavailable"],
    ["entry", { ...person, access_token: "service" }, "anonymous"],
    ["entry", { user: person.user, tenant: person.tenant }, "anonymous"],
    ["entry", { ...person, tenant: { id: person.user.id } }, "anonymous"],
  ]) {
    const calls = [];
    const result = await verifyCoreWorkspaceSession(cookie, core, scope, async (url, init) => {
      calls.push([String(url), init.signal, init.headers.Cookie]);
      if (calls.length === 1) return new Response(null, { status: 404 });
      return Response.json(body);
    });
    assert.equal(result, expected);
    assert.deepEqual(calls, [
      [core + "/api/v1/auth/session", calls[0][1], cookie],
      [core + "/api/v1/auth/me", calls[0][1], cookie],
    ]);
    assert.equal(calls[0][1], calls[1][1]);
  }
});

test("deduplication ends at the request boundary, including an in-flight lookup", async () => {
  let reads = 0;
  const fetchSession = async () => ++reads === 1 ? Response.json(identity) : new Response(null, { status: 401 });
  const first = createWorkspaceSessionResolver(cookie, core, fetchSession);
  const second = createWorkspaceSessionResolver(cookie, core, fetchSession);
  assert.equal(reads, 0);
  assert.deepEqual(await Promise.all([first("entry"), first("reference"), second("entry")]),
    ["verified", "verified", "revoked"]);
  assert.equal(await first("entry"), "verified");
  assert.equal(reads, 2);
});
