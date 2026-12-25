import assert from "node:assert/strict";
import { chromium } from "playwright";

// Use the candidate's built forms, routing and guards. Replace only the APIs.
const origin = "http://127.0.0.1:4312";
const fixtureCookie = "rs_" + "2".repeat(32) + "_" + "Q".repeat(43);
const identity = {
  user: { id: "11111111-1111-4111-8111-111111111111", name: "Member", email: "member@example.test" },
  tenant: { id: "22222222-2222-4222-8222-222222222222", mode: "CLOUD", plan: "FREE", slug: "fixture" },
  role: "owner", is_admin: false, access_token: null,
  onboarding: { completed: false, steps: [], items: [], self_hosted: false },
};
const browser = await chromium.launch({ channel: "chromium" });

async function scenario(name, start, target, {
  signup = false, signedIn = false, protectedPath = false, retry = false, oauth = false,
} = {}) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  if (signedIn) await context.addCookies([{ name: "repohive_session", value: fixtureCookie, url: origin }]);
  let member = signedIn;
  const writes = [], starts = [], errors = [], signupFields = [];
  try {
    await context.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      if (req.method() === "POST") {
        writes.push(url.pathname);
        if (url.pathname === "/api/v1/auth/signup") {
          signupFields.push(Object.keys(req.postDataJSON()).sort());
        }
        if (retry && writes.length === 1) {
          return route.fulfill({ status: 401, json: { detail: "Please try again" } });
        }
        member = true;
        // Core also sets the HttpOnly session cookie that server-side redirects read.
        await context.addCookies([{ name: "repohive_session", value: fixtureCookie, url: origin }]);
        return route.fulfill({ status: signup ? 201 : 200, json: identity });
      }
      if (url.pathname === "/api/v1/auth/me") {
        return member ? route.fulfill({ json: identity })
          : route.fulfill({ status: 401, json: { detail: "Session expired" } });
      }
      if (url.pathname === "/api/v1/auth/github/start") {
        starts.push({ navigation: req.isNavigationRequest(), params: [...url.searchParams] });
        return req.isNavigationRequest()
          ? route.fulfill({ contentType: "text/html", body: "<h1>Core OAuth handoff</h1>" })
          : route.fulfill({ status: 200, json: {} });
      }
      if (url.pathname === "/api/v1/setup/status") return route.fulfill({ json: identity.onboarding });
      return route.fulfill({ status: 503, json: { detail: "Isolated workspace fixture" } });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + start);
    if (protectedPath) {
      await page.waitForURL(url => url.pathname === "/login");
      assert.deepEqual([...new URL(page.url()).searchParams], [["r", start]]);
    }
    if (oauth) {
      await page.getByRole("button", { name: "Continue with GitHub" }).click();
      await page.getByRole("heading", { name: "Core OAuth handoff" }).waitFor();
      assert.deepEqual(starts, [false, true].map(navigation => ({
        navigation, params: [["next_path", target]],
      })));
      assert.deepEqual(writes, []);
    } else {
      if (!signedIn) {
        const form = signup ? "signup" : "login";
        if (signup) {
          await page.getByText("Cloud Pro ($29/mo)", { exact: true }).waitFor();
          await page.getByText(/New Cloud workspaces start on Cloud Free/).waitFor();
          await page.locator("#signup-name").fill(identity.user.name);
        }
        await page.locator("#" + form + "-email").fill(identity.user.email);
        await page.locator("#" + form + "-password").fill("synthetic-fixture");
        const submit = page.locator('form button[type="submit"]');
        await submit.click();
        if (retry) {
          await page.getByText("Please try again", { exact: true }).waitFor();
          await submit.click();
        }
        assert.deepEqual(starts, []);
      }
      await page.waitForURL(url => url.href === origin + target);
      assert.equal(page.url(), origin + target, name);
      if (signup && !signedIn) assert.deepEqual(signupFields, [["email", "name", "password"]]);
      if (target === "/dashboard/billing") {
        for (const text of ["50 concurrent runs", "20,000 sandbox mins / mo", "Up to 99,999 active repos, private & public"]) {
          await page.getByText(text, { exact: true }).waitFor();
        }
      }
      const count = signedIn ? 0 : retry ? 2 : 1;
      assert.deepEqual(writes, Array(count).fill(signup ? "/api/v1/auth/signup" : "/api/v1/auth/login"));
    }
    assert.deepEqual(errors, [], name);
    console.log("Workspace entry passed", name);
  } finally {
    await context.close();
  }
}

try {
  const destination = "/dashboard/runs?status=failed&label=a%2Bb&tag=one&tag=two";
  await scenario("expired guard and password return", destination, destination, { protectedPath: true });
  await scenario("setup alias", "/setup?step=github", "/setup?step=github", { protectedPath: true });
  await scenario("mobile bookmark", "/login?next=/dashboard/approvals", "/dashboard/approvals");
  await scenario("ambiguous return", "/login?r=/setup&r=/dashboard/repos&next=/setup", "/dashboard");
  await scenario("denied operator return", "/login?r=/admin&next=/setup", "/dashboard");
  await scenario("failed password then recovery", "/login?r=/dashboard/settings", "/dashboard/settings", { retry: true });
  await scenario("new account setup", "/signup?plan=pro&r=/dashboard/repos", "/dashboard/setup", { signup: true });
  await scenario("billing after sign-in", "/login?r=/dashboard/billing", "/dashboard/billing");
  await scenario("existing login", "/login", "/dashboard", { signedIn: true });
  await scenario("existing signup", "/signup", "/dashboard", { signedIn: true });
  await scenario("OAuth workspace", "/login?r=" + encodeURIComponent(destination), destination, { oauth: true });
  await scenario("OAuth signup", "/signup", "/dashboard/setup", { signup: true, oauth: true });
  await scenario("OAuth invalid target", "/login?r=//other.test&next=/setup", "/dashboard", { oauth: true });
} finally {
  await browser.close();
}
