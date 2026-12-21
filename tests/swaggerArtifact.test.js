const assert = require("node:assert/strict");
const { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const loader = require.resolve("../src/config/swagger");

test("the runtime loads an OpenAPI artifact and explains missing or invalid files", (t) => {
  const root = mkdtempSync(path.join(tmpdir(), "swagger-artifact-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const runtime = path.join(root, "src", "config");
  const generated = path.join(root, "generated");
  mkdirSync(runtime, { recursive: true });
  mkdirSync(generated);
  const targetLoader = path.join(runtime, "swagger.js");
  const artifact = path.join(generated, "openapi.json");
  copyFileSync(loader, targetLoader);

  assert.throws(() => require(targetLoader), /documentation is missing: run npm run build:docs/);
  writeFileSync(artifact, "not JSON");
  assert.throws(() => require(targetLoader), /documentation is invalid: regenerate it/);
  writeFileSync(artifact, JSON.stringify({ openapi: "3.0.3", paths: {} }));
  assert.throws(() => require(targetLoader), /documentation is invalid: regenerate it/);

  const valid = { openapi: "3.0.3", info: { title: "Fixture" }, paths: { "/fixture": { get: {} } } };
  writeFileSync(artifact, JSON.stringify(valid));
  assert.deepEqual(require(targetLoader), valid);
  t.after(() => delete require.cache[targetLoader]);
});
