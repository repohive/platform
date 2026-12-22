import assert from "node:assert/strict";
import test from "node:test";
import {
  hasVerifiedWorkspaceSession, isWorkspaceAuthEntry, isWorkspaceDocumentCandidate, isWorkspaceLoginRecovery,
} from "../src/lib/server-workspace-session.ts";

const core = "http://core.fixture:8000";
const cookie = "repohive_session=rs_" + "1".repeat(32) + "_" + "X".repeat(43);
const person = { user: { id: "11111111-1111-4111-8111-111111111111" },
  tenant: { id: "22222222-2222-4222-8222-222222222222" } };

test("recognition applies only to direct workspace form GET and HEAD routes", () => {
  for (const route of ["/login", "/signup"]) {
    assert.equal(isWorkspaceAuthEntry("GET", route), true);
    assert.equal(isWorkspaceAuthEntry("HEAD", route), true);
    assert.equal(isWorkspaceAuthEntry("POST", route), false);
  }
  for (const route of ["/", "/dashboard", "/setup", "/admin", "/login/extra", "/signup/extra", "/api/v1/auth/me"]) {
    assert.equal(isWorkspaceAuthEntry("GET", route), false);
  }
});

test("login return and error request markers preserve the recovery form without interpreting values", () => {
  const recovery = (path) => {
    const request = new URL(path, "https://platform.fixture");
    return isWorkspaceLoginRecovery(request.pathname, request.searchParams);
  };
  for (const path of [
    "/login?r=%2Fdashboard%2Fruns",
    "/login?r=",
    "/login?r=%2Fdashboard&r=%2Fdashboard%2Fsetup",
    "/login?%72=%ZZ",
    "/login?next=%2Fsetup",
    "/login?next",
    "/login?error=forbidden",
    "/login?error",
    "/login?error=temporary&error=",
  ]) {
    assert.equal(recovery(path), true, path);
  }
  for (const path of ["/login", "/login?ref=site", "/signup?plan=pro", "/dashboard?r=%2Fdashboard"]) {
    assert.equal(recovery(path), false, path);
  }
});

test("known Next fetch, prefetch and non-document requests do not use the shortcut", () => {
  assert.equal(isWorkspaceDocumentCandidate(new Headers()), true);
  assert.equal(isWorkspaceDocumentCandidate(new Headers({
    "sec-fetch-mode": "navigate", "sec-fetch-dest": "document",
  })), true);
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
  ]) {
    assert.equal(isWorkspaceDocumentCandidate(new Headers(values)), false, JSON.stringify(values));
  }
});

test("recognition asks configured Core with a bounded no-store check, forwarding only the session", async () => {
  let calls = 0;
  assert.equal(await hasVerifiedWorkspaceSession("theme=dark; " + cookie + "; sample=value", core, async (url, init) => {
    calls += 1;
    assert.equal(url, core + "/api/v1/auth/me");
    assert.deepEqual(init.headers, { Cookie: cookie });
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal instanceof AbortSignal);
    assert.equal(init.signal.aborted, false);
    return Response.json(person);
  }), true);
  assert.equal(calls, 1);
});

test("missing, malformed and ambiguous cookies do not call Core", async () => {
  let calls = 0;
  for (const header of [null, "theme=dark", "repohive_session=bad", cookie + "; " + cookie]) {
    assert.equal(await hasVerifiedWorkspaceSession(header, core, async () => {
      calls += 1;
      return Response.json(person);
    }), false);
  }
  assert.equal(calls, 0);
});

test("stale, unavailable, oversized, malformed and service-only sessions leave the original form", async () => {
  for (const reply of [
    () => new Response(null, { status: 401 }),
    () => new Response(null, { status: 503 }),
    () => new Response("not JSON", { headers: { "Content-Type": "application/json" } }),
    () => Response.json({ ...person, user: { id: "00000000-0000-0000-0000-000000000000" } }),
    () => Response.json({ ...person, padding: "X".repeat(70_000) }),
    () => Response.json({ ...person, tenant: null }),
    () => { throw new DOMException("Simulated deadline", "TimeoutError"); },
  ]) {
    assert.equal(await hasVerifiedWorkspaceSession(cookie, core, async () => reply()), false);
  }
});
