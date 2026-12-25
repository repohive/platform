import assert from "node:assert/strict";
import { test } from "node:test";
import { repositoryHoldLabel, repositorySelectionGuidance } from "../src/lib/repository-allowance.ts";

const free = (active, discovered, limit = 2) => ({
  active, discovered, limit, remaining: Math.max(0, limit - active), plan: "FREE", cloud: true,
});

test("org install with more repositories than the Free limit asks the user to pick within it", () => {
  const text = repositorySelectionGuidance(free(0, 13), ["acme-org"]);
  assert.equal(text, "Connected GitHub account: @acme-org. 13 repositories discovered. Your Free plan allows up to 2 active repositories — 0 of 2 used. Pick up to 2 repositories to activate; the rest stay linked but inactive.");
});

test("partial usage reports remaining slots", () => {
  const text = repositorySelectionGuidance(free(1, 13), ["acme-org"]);
  assert.match(text, /1 of 2 used\. Pick up to 1 repository to activate/);
});

test("Pro limit of 10 is described with the plan name", () => {
  const text = repositorySelectionGuidance({ ...free(3, 13, 10), plan: "PRO" }, ["acme-org", "octo"]);
  assert.match(text, /^Connected GitHub accounts: @acme-org, @octo\. /);
  assert.match(text, /Your Pro plan allows up to 10 active repositories — 3 of 10 used\. Pick up to 7 repositories/);
});

test("full allowance tells the user to deactivate or upgrade", () => {
  assert.match(repositorySelectionGuidance(free(2, 13)), /2 of 2 used\. No slots remain: deactivate an active repository or upgrade/);
});

test("over-cap workspace is told how many to deactivate", () => {
  assert.match(repositorySelectionGuidance(free(4, 13)), /4 of 2 used\. Deactivate 2 repositories to get back within your limit/);
  assert.match(repositorySelectionGuidance(free(3, 13)), /Deactivate 1 repository to get back/);
});

test("small inventories do not claim repositories stay inactive", () => {
  const text = repositorySelectionGuidance(free(0, 2), []);
  assert.equal(text, "2 repositories discovered. Your Free plan allows up to 2 active repositories — 0 of 2 used. Pick up to 2 repositories to activate.");
  assert.match(repositorySelectionGuidance(free(0, 0)), /Link repositories from GitHub/);
});

test("self-hosted workspaces have no plan limit", () => {
  const text = repositorySelectionGuidance({ ...free(3, 13), cloud: false });
  assert.equal(text, "13 repositories discovered. 3 activated.");
});

test("hold labels mark private repositories as needing a paid plan", () => {
  assert.equal(repositoryHoldLabel("private_plan"), "Private · requires a paid plan");
  assert.equal(repositoryHoldLabel("limit_reached"), "Plan limit reached");
  assert.equal(repositoryHoldLabel(null), null);
});
