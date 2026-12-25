import { request as httpRequest } from "node:http";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chromium" });
const origins = ["http://127.0.0.1:4311", "http://127.0.0.1:4312"];
const widths = [320, 390, 1280];
const routes = ["/login", "/admin"];
const selector = 'button[aria-label^="Theme:"]';

async function compareSurface(origin, path, width, colorScheme) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await ctx.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/v1/auth/me") {
        return path === "/admin"
          ? route.fulfill({ json: { user: { email: "operator@example.test" }, is_super_admin: true } })
          : route.fulfill({ status: 401, json: { detail: "Anonymous" } });
      }
      if (url.pathname.endsWith("/admin/overview")) {
        return route.fulfill({ json: {
          total_tenants: 1, active_tenants: 1, suspended_tenants: 0, total_users: 1,
          total_repos: 1, enabled_repos: 1, active_runs: 0, sandbox_minutes_month: 0,
          contacts: { open: 0, new: 0, in_progress: 0 }, health: { database: "ok", temporal: "ok" },
        } });
      }
      if (url.pathname.startsWith("/api/")) return route.abort();
      return route.continue();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("console", m => {
      if (m.type() === "error" && /hydrat|Minified React error/i.test(m.text())) errors.push(m.text());
    });
    page.setDefaultTimeout(8000);
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200);
    await page.locator("h1").first().waitFor();
    await page.locator(selector + ":visible").first().waitFor();
    if (path === "/admin") {
      await page.locator("h1.admin-title").waitFor();
      await page.locator("dl.admin-panel").waitFor();
      const button = page.getByRole("button", { name: "Sign out", exact: true });
      // Flex items compute inline-flex as flex. Check the rendered control.
      const layout = await button.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.display, style.minHeight, style.alignItems, style.borderTopWidth];
      });
      assert.deepEqual(layout, ["flex", "36px", "center", "1px"]);
    }
    await page.evaluate(() => document.fonts.ready);
    const mark = page.locator('svg[viewBox="0 0 32 32"]:visible').first();
    await mark.waitFor();
    const visual = await page.evaluate(() => {
      const root = document.documentElement;
      const styles = getComputedStyle(root);
      const properties = Array.from(styles).filter(key => key.startsWith("--rh-")).sort();
      const heading = document.querySelector("h1");
      const h = getComputedStyle(heading);
      return {
        theme: root.dataset.theme, preference: root.dataset.themePref,
        palette: Object.fromEntries(properties.map(key => [key, styles.getPropertyValue(key)])),
        background: getComputedStyle(document.body).backgroundColor,
        heading: [heading.innerText, h.color, h.fontSize, h.fontFamily, heading.offsetWidth, heading.offsetHeight],
        viewport: [root.clientWidth, root.scrollWidth],
      };
    });
    assert.equal(visual.theme, colorScheme);
    assert.equal(visual.preference, "system");
    assert.ok(Object.keys(visual.palette).length >= 26);
    assert.equal(visual.palette["--rh-paper"].trim().toLowerCase(), colorScheme === "light" ? "#f7f5f0" : "#121210");
    const image = await mark.screenshot({ animations: "disabled" });
    const sizes = await page.evaluate(() => {
      const entries = performance.getEntriesByType("resource");
      return [".css", ".js"].map(ext => entries.filter(e => new URL(e.name).pathname.endsWith(ext))
        .reduce((total, e) => total + e.decodedBodySize, 0));
    });
    if (width === 1280) console.log(origin, path, colorScheme, "decoded CSS and JS bytes", sizes);
    if (origin === origins[1]) {
      const button = page.locator(selector + ":visible").first();
      await button.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(selector => {
        const buttons = [...document.querySelectorAll(selector)];
        return document.documentElement.dataset.themePref === "light" && buttons.length &&
          buttons.every(b => b.getAttribute("aria-label") === "Theme: light. Switch to dark");
      }, selector);
      await page.setViewportSize({ width: width < 768 ? 1280 : 390, height: 900 });
      await page.getByRole("button", { name: "Theme: light. Switch to dark" }).first().click();
      await page.waitForFunction(() => document.documentElement.dataset.themePref === "dark");
      assert.equal(await page.evaluate(() => localStorage.getItem("repohive-theme")), "dark");
    }
    assert.deepEqual(errors, []);
    return { visual, image };
  } finally {
    await ctx.close();
  }
}

// Loopback-only operator host. The browser receives a valid non-admin
// identity from a fake Core and must never try to revoke that session.
async function verifyLocalDenial() {
  const origin = "http://admin.localhost:4312";
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const calls = [];
  try {
    await ctx.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      calls.push([route.request().method(), url.pathname]);
      if (url.pathname === "/api/v1/auth/me") {
        return route.fulfill({ json: { user: { email: "member@example.test" }, is_admin: false } });
      }
      return route.fulfill({ status: 403, json: { detail: "Denied" } });
    });
    // Without a session cookie the server sends the visit to operator sign-in.
    // fetch() drops an explicit Host header, so use node:http for the operator host.
    const anonymous = await new Promise((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port: 4312, path: "/admin", headers: { Host: "admin.localhost:4312" } }, res => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
      });
      req.on("error", reject);
      req.end();
    });
    assert.equal(anonymous.status, 307);
    assert.equal(new URL(anonymous.headers.location, origin).pathname, "/login");
    assert.equal(new URL(anonymous.headers.location, origin).search, "?r=%2Fadmin");
    assert.equal(anonymous.headers["x-robots-tag"], "noindex, nofollow");
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(origin + "/admin");
    await page.waitForURL(origin + "/login?r=%2Fadmin");
    assert.ok(calls.every(call => call[1] !== "/api/v1/auth/logout"), "No logout request");
    console.log("Anonymous Admin visit redirected on the server without any logout requests.");
  } finally {
    await ctx.close();
  }
}

try {
  // Simulate provider returns on the candidate only. No payment service calls.
  for (const suffix of ["", "?checkout=success", "?checkout=cancel"]) {
    const response = await fetch(origins[1] + "/billing" + suffix, { redirect: "manual" });
    assert.equal(response.status, 307);
    const location = new URL(response.headers.get("location"), origins[1]);
    assert.equal(location.href, origins[1] + "/dashboard/billing" + suffix);
    await response.body?.cancel();
  }
  await verifyLocalDenial();
  for (const path of routes) {
    for (const width of widths) {
      for (const scheme of ["light", "dark"]) {
        const [base, candidate] = await Promise.all(origins.map(url => compareSurface(url, path, width, scheme)));
        assert.deepEqual(candidate.visual, base.visual);
        assert.ok(candidate.image.equals(base.image), "BrandMark pixels differ");
        console.log("Design parity passed", path, width, scheme);
      }
    }
  }
} finally {
  await browser.close();
}
