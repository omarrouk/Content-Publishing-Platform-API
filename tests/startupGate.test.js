const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const path = require("node:path");
const test = require("node:test");

const server = require.resolve("../server");
const db = require.resolve("../src/config/db");
const app = require.resolve("../src/app");
const fixture = `
  const [server, db, app, mode] = process.argv.slice(1);
  let connected = false;
  require.cache[db] = { exports: async () => {
    await new Promise((resolve) => setImmediate(resolve));
    if (mode === "reject") throw new Error("INERT_PRIVATE_DRIVER_DETAIL");
    connected = true;
    console.log("Fixture connected");
  } };
  require.cache[app] = { exports: { listen(port, callback) {
    if (!connected) throw new Error("Not yet connected");
    callback();
    return { close(callback) { callback(); } };
  } } };
  require(server);
`;

function launch(env, mode = "connect") {
  const cwd = mkdtempSync(path.join(tmpdir(), "content-boot-test-"));
  try {
    const result = spawnSync(process.execPath, ["-e", fixture, server, db, app, mode], {
      cwd,
      env: { NODE_ENV: process.env.NODE_ENV || "test", PORT: "3123", ...env },
      encoding: "utf8",
      timeout: 5000,
    });
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const configured = { MONGODB_URI: "INERT_DB_FIXTURE_VALUE", JWT_SECRET: "INERT_SIGNING_FIXTURE_VALUE" };

test("startup reports all missing or blank required settings before connecting or listening", () => {
  const result = launch({ JWT_SECRET: "   " });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Startup failed: set MONGODB_URI, JWT_SECRET\./);
  assert.doesNotMatch(result.stdout, /Fixture connected|App Is Running/);
});

test("startup waits for a successful connection before listening and does not require mail settings", () => {
  const result = launch(configured);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Fixture connected\s+App Is Running On Port: 3123/);
});

test("initial connection failure prevents listening and does not print raw diagnostic data", () => {
  const result = launch(configured, "reject");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Startup failed: could not connect to MongoDB\./);
  assert.doesNotMatch(result.stdout + result.stderr, /App Is Running|INERT_PRIVATE_DRIVER_DETAIL|INERT_DB_FIXTURE_VALUE|INERT_SIGNING_FIXTURE_VALUE/);
});
