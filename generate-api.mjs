import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Update both pins when reviewing an exported Core schema. Local generation
// with an explicit path can preview the next schema before committing its pins.
const revision = "eec4bdde6c8acf84ddcbd6e16142e553758653e8";
const digest = "8e4dbfea758866555ab99d5ab668a61a7077fb14cb967d5dff5a8159da127bba";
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
const session = schema.paths["/api/v1/auth/session"].get;
assert.deepEqual(session.security, [{ WorkspaceCookie: [] }]);
assert.equal(session.responses[200].content["application/json"].schema.$ref, "#/components/schemas/WorkspaceSessionDTO");
const identity = schema.components.schemas.WorkspaceSessionDTO;
assert.deepEqual(Object.keys(identity.properties).sort(), ["tenant_id", "user_id"]);
assert.deepEqual([...identity.required].sort(), ["tenant_id", "user_id"]);
assert.ok(Object.values(identity.properties).every(field => field.format === "uuid"));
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
