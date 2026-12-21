const assert = require("node:assert/strict");
const net = require("node:net");
const test = require("node:test");
const { performance } = require("node:perf_hooks");
const { MongoClient } = require("mongodb");
const { databaseWritable, databaseProbeTimeoutMs } = require("../src/utils/databaseReadiness");

const connected = (db) => ({ readyState: 1, db });

test("readiness skips disconnected state and requires a primary hello reply", async () => {
  const noCall = { command: () => assert.fail("Do not probe without a connection") };
  assert.equal(await databaseWritable({ readyState: 0, db: noCall }), false);
  assert.equal(await databaseWritable(connected(null)), false);
  for (const primary of [false, true]) {
    const db = { async command(command, options) {
      assert.deepEqual(command, { hello: 1 });
      assert.equal(options.readPreference, "primary");
      assert.ok(options.signal instanceof AbortSignal);
      return { isWritablePrimary: primary };
    } };
    assert.equal(await databaseWritable(connected(db)), primary);
  }
  assert.equal(await databaseWritable(connected({ command() { throw new Error("Synthetic diagnostic"); } })), false);
});

test("the pinned driver's readiness command stops waiting when its signal expires", { timeout: 5000 }, async (t) => {
  // A quiet loopback peer models a network that accepts a socket but never answers.
  const sockets = new Set();
  const quiet = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => {});
  });
  await new Promise((resolve, reject) => {
    quiet.once("error", reject);
    quiet.listen(0, "127.0.0.1", resolve);
  });
  const client = new MongoClient(`mongodb://127.0.0.1:${quiet.address().port}/synthetic`, { serverSelectionTimeoutMS: 5000 });
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await Promise.all([client.close(), new Promise((resolve) => quiet.close(resolve))]);
  });
  const start = performance.now();
  const db = client.db("synthetic");
  let rejectedWith;
  const original = db.command.bind(db);
  const tracked = { command(command, options) {
    return original(command, options).catch((error) => { rejectedWith = error; throw error; });
  } };
  assert.equal(await databaseWritable(connected(tracked)), false);
  assert.equal(rejectedWith?.name, "TimeoutError");
  const elapsed = performance.now() - start;
  assert.ok(elapsed >= databaseProbeTimeoutMs - 50 && elapsed < 2500, `Probe took ${elapsed} ms`);
});
