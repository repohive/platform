import assert from "node:assert/strict";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import {
  signalMobileReady, triggerHaptic, shareItem, openExternalUrl,
  requestPushRegistration, requestLocalTestNotification,
} from "./src/lib/mobile-bridge.ts";

const path = process.env.MOBILE_BRIDGE;
assert.ok(path, "Set MOBILE_BRIDGE to the native checkout's src/bridge.ts");
const { parseBridgeMessage } = await import(pathToFileURL(path));

test("messages emitted by Platform are accepted by the shipped native receiver", async () => {
  const messages = [];
  globalThis.window = { ReactNativeWebView: { postMessage: text => messages.push(text) } };
  try {
    signalMobileReady();
    for (const style of ["light", "medium", "heavy", "success", "warning", "error", "selection"]) {
      triggerHaptic(style);
    }
    openExternalUrl("https://example.test/");
    requestPushRegistration();
    requestLocalTestNotification({ title: "Test", body: "Body", route: "/dashboard" });
    for (const input of [{ text: "summary" }, { url: "https://example.test/" },
      { title: "Run", text: "details", url: "https://example.test/dashboard" }]) {
      assert.equal(await shareItem(input), "native");
    }
    const seen = new Set();
    for (const raw of messages) {
      const result = parseBridgeMessage(raw);
      assert.equal(result.ok, true, result.error);
      assert.deepEqual(result.message, JSON.parse(raw));
      seen.add(result.message.type);
    }
    assert.deepEqual(seen, new Set(["READY", "HAPTIC", "SHARE", "OPEN_EXTERNAL",
      "PUSH_REGISTER_REQUEST", "LOCAL_NOTIFICATION_TEST"]));
    messages.length = 0;
    for (const input of [{ title: "title only" }, {}, { text: " " }, { url: "file:///tmp" },
      { text: "details", url: "https://user@example.test/" }, { title: "z".repeat(2001), text: "test" },
      { text: "x".repeat(2001) }, { text: "\x01".repeat(2000), title: "\x02".repeat(2000) }]) {
      assert.notEqual(await shareItem(input), "native");
    }
    assert.deepEqual(messages, []);
  } finally {
    delete globalThis.window;
  }
});
