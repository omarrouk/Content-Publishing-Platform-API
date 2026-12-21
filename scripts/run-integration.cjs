const { spawnSync } = require("node:child_process");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const mode = process.env.NODE_ENV || "development";
if (process.platform === "win32" || !["development", "production"].includes(mode)) {
  console.error("Local integration tests need Unix sockets and NODE_ENV=development or production.");
  process.exit(1);
}

// The application and mongod run with this allowlist, never the caller's full environment.
const env = { NODE_ENV: mode, PATH: process.env.PATH || "" };
if (process.env.MONGOD_BIN) env.MONGOD_BIN = path.resolve(process.env.MONGOD_BIN);

for (const args of [["scripts/build-swagger.js"], ["--test", "integration/smoke.cjs"]]) {
  const result = spawnSync(process.execPath, args, { cwd: root, env, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
