import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Update both pins when reviewing an exported Core schema. Local generation
// with an explicit path can preview the next schema before committing its pins.
const revision = "b713881d1fa87a88fa14dd2023fbb46a1831d50d";
const digest = "8f81e8836c3a2770e9e96aaf67fcc7f6e3ed683d32b2fd69ced67b9503d63a3a";
async function download() {
  const response = await fetch("https://raw.githubusercontent.com/repohive/core/" +
    revision + "/packages/contracts/openapi.json", { signal: AbortSignal.timeout(20000) });
  assert.ok(response.ok, "Could not fetch Core schema, status " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(createHash("sha256").update(bytes).digest("hex"), digest, "Unexpected Core schema");
  return bytes;
}

const input = process.argv[2];
const bytes = input ? readFileSync(input) : await download();
const schema = JSON.parse(bytes);
assert.equal(schema.openapi, "3.1.0");
const patch = schema.paths["/api/v1/repos/{repo_id}/activation"].patch;
assert.equal(patch.requestBody.content["application/json"].schema.$ref, "#/components/schemas/RepositoryDeactivation");
assert.equal(patch.responses[200].content["application/json"].schema.$ref, "#/components/schemas/RepositoryDTO");
assert.equal(schema.components.schemas.RepositoryDeactivation.properties.enabled.const, false);
assert.ok(schema.components.schemas.RepositoryDeactivation.required.includes("enabled"));

const dir = mkdtempSync(join(tmpdir(), "repohive-api-"));
try {
  const source = join(dir, "openapi.json");
  const output = join(dir, "api-types.ts");
  writeFileSync(source, bytes);
  execFileSync("pnpm", ["dlx", "openapi-typescript@7.10.1", source, "-o", output], { stdio: "inherit" });
  writeFileSync(new URL("./src/lib/api-types.ts", import.meta.url), readFileSync(output));
} finally {
  rmSync(dir, { force: true, recursive: true });
}
