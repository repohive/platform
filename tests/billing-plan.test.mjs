import assert from "node:assert/strict";
import { test } from "node:test";
import {
  billingErrorMessage,
  billingRedirectOutcome,
  parsePlanHint,
  postSignupDestination,
} from "../src/lib/billing-plan.ts";

test("pricing ?plan= hints are normalized and unknown values ignored", () => {
  assert.equal(parsePlanHint("pro"), "PRO");
  assert.equal(parsePlanHint("TEAM"), "TEAM");
  assert.equal(parsePlanHint(" free "), "FREE");
  assert.equal(parsePlanHint("enterprise"), "ENTERPRISE");
  assert.equal(parsePlanHint("gold"), null);
  assert.equal(parsePlanHint(null), null);
});

test("paid plan choices continue from signup to billing with the plan selected", () => {
  assert.equal(postSignupDestination("PRO"), "/dashboard/billing?plan=pro");
  assert.equal(postSignupDestination("TEAM"), "/dashboard/billing?plan=team");
  assert.equal(postSignupDestination("FREE"), "/dashboard/setup");
  assert.equal(postSignupDestination(null), "/dashboard/setup");
});

test("checkout and portal responses redirect only to https Stripe URLs", () => {
  assert.deepEqual(
    billingRedirectOutcome({ url: "https://checkout.stripe.com/c/pay/abc", self_hosted: false }, "checkout"),
    { kind: "redirect", url: "https://checkout.stripe.com/c/pay/abc" },
  );
  const selfHosted = billingRedirectOutcome({ url: null, self_hosted: true }, "portal");
  assert.equal(selfHosted.kind, "notice");
  assert.match(selfHosted.message, /self-hosted/);
  assert.equal(billingRedirectOutcome({ url: null, self_hosted: false }, "checkout").kind, "error");
  assert.equal(billingRedirectOutcome({ url: "javascript:alert(1)", self_hosted: false }, "checkout").kind, "error");
});

test("billing API failures become clear messages", () => {
  const err = (status, message) => Object.assign(new Error(message), { status });
  assert.match(billingErrorMessage(err(503, "Stripe billing is not configured"), "checkout"), /not configured/);
  assert.match(billingErrorMessage(err(422, "Tenant has no billing customer"), "portal"), /Upgrade to Pro or Team first/);
  assert.match(billingErrorMessage(err(422, "Manage the current subscription through the billing portal"), "checkout"), /Manage subscription/);
  assert.match(billingErrorMessage(err(422, "No checkout price configured for plan"), "checkout"), /not available for this plan/);
  assert.match(billingErrorMessage(err(0, "Unable to reach the server."), "portal"), /Unable to reach/);
});
