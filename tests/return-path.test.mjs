import assert from "node:assert/strict";
import test from "node:test";
import {
  WORKSPACE_HOME, beginWorkspaceAuthAction, workspaceLoginPath, workspaceOAuthReturnPath,
  workspaceReturnParam, workspaceReturnPath,
} from "../src/lib/return-path.ts";

test("workspace guard and login retain the exact app path and query", () => {
  const path = "/dashboard/runs/run-123?status=failed&label=a%2Bb&q=hello+world&sort=x&q=&tab=details";
  const login = new URL(workspaceLoginPath(path), "https://platform.example");
  assert.equal(login.pathname, "/login");
  assert.deepEqual([...login.searchParams.entries()], [["r", path]]);
  assert.equal(workspaceReturnParam(login.searchParams), path);
  assert.equal(workspaceOAuthReturnPath(path), path);
  assert.equal(workspaceReturnPath("/dashboard?filter=https%3A%2F%2Fexample.test"), "/dashboard?filter=https%3A%2F%2Fexample.test");
});

test("missing, ambiguous and non-workspace return paths default to the dashboard", () => {
  assert.equal(workspaceReturnParam(new URLSearchParams()), WORKSPACE_HOME);
  assert.equal(workspaceReturnParam(new URLSearchParams("r=%2Fdashboard%2Fruns&r=%2Fdashboard%2Fsettings")), WORKSPACE_HOME);
  for (const target of [null, "", "dashboard", "https://outside.test/dashboard", "//outside.test/dashboard",
    "/login", "/signup", "/admin/audit", "/api/v1/auth/me", "/dashboarding", "/dashboard//runs",
    "/setup/", "/setup/login", "/setups", "/%73etup", "/setup%2f",
    "/dashboard/../login", "/dashboard/%2e%2e/login", "/dashboard/%252e%252e/login",
    "/dashboard/%2F%2Foutside.test", "/dashboard/%5Coutside.test", "/dashboard/%23login",
    "/dashboard/%FF", "/dashboard/runs?bad=%zz", "/dashboard/runs#login", "/dashboard/runs?bad=\nlogin",
    "/dashboard/runs?" + "x".repeat(8192)]) {
    assert.equal(workspaceReturnPath(target), WORKSPACE_HOME, String(target));
  }
});

test("the exact setup alias keeps its full query through password and OAuth returns", () => {
  const alias = "/setup?step=github&tab=a%2Bb&source=mobile";
  const login = new URL(workspaceLoginPath(alias), "https://platform.example");
  assert.equal(workspaceReturnParam(login.searchParams), alias);
  assert.equal(workspaceOAuthReturnPath(alias), alias);
});

test("legacy mobile next uses the same allowlist only when r is not present", () => {
  const legacy = "/dashboard/approvals?review=pending";
  assert.equal(workspaceReturnParam(new URLSearchParams({ next: legacy })), legacy);
  assert.equal(workspaceReturnParam(new URLSearchParams({ next: "/setup?source=mobile" })), "/setup?source=mobile");
  assert.equal(workspaceReturnParam(new URLSearchParams({ r: "/dashboard/repos", next: legacy })), "/dashboard/repos");
  assert.equal(workspaceReturnParam(new URLSearchParams({ r: "/login", next: legacy })), WORKSPACE_HOME);
  assert.equal(workspaceReturnParam(new URLSearchParams({ r: "", next: legacy })), WORKSPACE_HOME);
  assert.equal(workspaceReturnParam(new URLSearchParams({ next: "//outside.test/dashboard" })), WORKSPACE_HOME);
  assert.equal(workspaceReturnParam(new URLSearchParams([["next", legacy], ["next", legacy]])), WORKSPACE_HOME);
});

test("password return preserves normal query escapes; OAuth honors Core's stricter fallback", () => {
  const path = "/dashboard/repos?filter=a%5Cb&ref=release";
  assert.equal(workspaceReturnParam(new URLSearchParams({ r: path })), path);
  assert.equal(workspaceOAuthReturnPath(path), WORKSPACE_HOME);
  assert.equal(workspaceOAuthReturnPath("/dashboard/setup"), "/dashboard/setup");
});

test("password and OAuth share a synchronous action latch", () => {
  const currentAction = { current: false };
  assert.equal(beginWorkspaceAuthAction(currentAction, false), false);
  assert.equal(currentAction.current, false);
  assert.equal(beginWorkspaceAuthAction(currentAction, true), true);
  assert.equal(beginWorkspaceAuthAction(currentAction, true), false);
  currentAction.current = false;
  assert.equal(beginWorkspaceAuthAction(currentAction, true), true);
});

test("only registered reference documents are valid password and OAuth returns", () => {
  for (const path of ["/reference", "/reference/uic", "/reference/style", "/reference/pattern"]) {
    const login = new URL(workspaceLoginPath(path), "https://platform.example");
    assert.equal(workspaceReturnParam(login.searchParams), path);
    assert.equal(workspaceOAuthReturnPath(path + "?discard=anything"), path);
  }
  for (const path of [
    "/reference/", "/reference/uic/", "/reference/uic/book/index.html",
    "/reference/style/unknown", "/reference/pattern/data.json", "/reference/pattern/", "/reference/%73tyle",
  ]) {
    assert.equal(workspaceReturnPath(path), WORKSPACE_HOME);
    assert.equal(workspaceOAuthReturnPath(path), WORKSPACE_HOME);
  }
  assert.equal(workspaceReturnParam(new URLSearchParams([
    ["r", "/reference/uic"], ["r", "/reference/style"],
  ])), WORKSPACE_HOME);
});
