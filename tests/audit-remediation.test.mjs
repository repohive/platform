import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("RH-08: platform api.ts never writes session tokens to localStorage", () => {
  const apiSrc = readFileSync(resolve("src/lib/api.ts"), "utf8");
  assert.equal(apiSrc.includes("localStorage.setItem"), false, "api.ts must not call localStorage.setItem");
  assert.equal(apiSrc.includes("localStorage.getItem"), false, "api.ts must not call localStorage.getItem");
  assert.equal(apiSrc.includes('credentials: "include"'), true, "fetchJson must send HttpOnly cookies via credentials: include");
});

test("RH-13: platform middleware validates Host allowlist and next.config sets CSP + HSTS", () => {
  const mwSrc = readFileSync(resolve("src/middleware.ts"), "utf8");
  assert.equal(mwSrc.includes("isAllowedHost"), true, "middleware redirectTo must validate Host");
  const cfgSrc = readFileSync(resolve("next.config.ts"), "utf8");
  assert.equal(cfgSrc.includes("Content-Security-Policy"), true);
  assert.equal(cfgSrc.includes("frame-ancestors 'none'"), true);
  assert.equal(cfgSrc.includes("Strict-Transport-Security"), true);
});

test("RH-15: Rollbacks modal uses native <dialog> with aria-labelledby and htmlFor/id", () => {
  const rbSrc = readFileSync(resolve("src/app/dashboard/rollbacks/page.tsx"), "utf8");
  assert.equal(rbSrc.includes("<dialog"), true);
  assert.equal(rbSrc.includes("aria-labelledby={dialogTitleId}"), true);
  assert.equal(rbSrc.includes("htmlFor={reasonInputId}"), true);
  assert.equal(rbSrc.includes("id={reasonInputId}"), true);
  assert.equal(rbSrc.includes('role="dialog"'), false);
});

test("admin host keeps favicon routes and skips anonymous /auth/me on login", () => {
  const cfgSrc = readFileSync(resolve("next.config.ts"), "utf8");
  assert.equal(cfgSrc.includes("icon\\.svg$"), true, "admin rewrite must leave /icon.svg on the filesystem route");
  const authSrc = readFileSync(resolve("src/lib/auth.tsx"), "utf8");
  assert.equal(authSrc.includes("if (isPublicAuthPage && !getStoredToken())"), true);
  assert.equal(authSrc.includes("if (!admin && isPublicAuthPage && !getStoredToken())"), false);
  const mwSrc = readFileSync(resolve("src/middleware.ts"), "utf8");
  assert.equal(mwSrc.includes('request.nextUrl.searchParams.get("error") === "forbidden"'), true);
});
