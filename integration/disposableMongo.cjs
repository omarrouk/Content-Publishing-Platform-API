const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const net = require("node:net");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const { mongo: { MongoClient } } = require("mongoose");

async function freeLoopbackPort() {
  const reservation = net.createServer();
  await new Promise((resolve, reject) => {
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", resolve);
  });
  const { port } = reservation.address();
  await new Promise((resolve, reject) => reservation.close((error) => error ? reject(error) : resolve()));
  return port;
}

module.exports = async function disposableMongo(directory, replica) {
  const port = await freeLoopbackPort();
  const dbPath = path.join(directory, replica ? "replica" : "standalone");
  const logPath = `${dbPath}.log`;
  await fs.mkdir(dbPath);
  const replicaSet = "cpIntegration";
  const socket = `${dbPath}.sock`;
  if (Buffer.byteLength(socket) > 100) throw new Error("Temporary path is too long for a MongoDB Unix socket.");
  const uri = `mongodb://${encodeURIComponent(socket)}/smoke?directConnection=true`;
  const child = spawn(process.env.MONGOD_BIN || "mongod", [
    "--bind_ip", replica ? `127.0.0.1,${socket}` : socket, "--port", String(port),
    "--unixSocketPrefix", directory, "--dbpath", dbPath,
    "--logpath", logPath, ...(replica ? ["--replSet", replicaSet] : []),
  ], { cwd: directory, env: { PATH: process.env.PATH || "", HOME: directory }, stdio: "ignore" });
  let closedFlag = false;
  let startupError;
  child.once("error", (error) => { startupError = error; });
  const closed = new Promise((resolve) => child.once("close", () => { closedFlag = true; resolve(); }));
  async function close() {
    if (closedFlag) return;
    if (child.pid) child.kill("SIGTERM");
    if (await Promise.race([closed.then(() => true), delay(5000, false, { ref: false })])) return;
    child.kill("SIGKILL");
    await closed;
    throw new Error("Local mongod did not stop cleanly.");
  }

  let client, admin;
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (startupError || closedFlag) throw new Error("Local fixture mongod failed to start. Check MONGOD_BIN.", { cause: startupError });
      const stat = await fs.lstat(socket).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
      if (stat?.isSocket()) {
        client = new MongoClient(uri, { serverSelectionTimeoutMS: 500, connectTimeoutMS: 500 });
        admin = client.db("admin");
        try {
          await admin.command({ hello: 1 });
          ready = true;
          break;
        } catch (error) {
          await client.close();
          if (attempt === 99) throw error;
        }
      }
      await delay(50);
    }
    if (!ready) throw new Error("The fixture mongod did not open its private socket.");
    if (replica) {
      await admin.command({ replSetInitiate: { _id: replicaSet, members: [{ _id: 0, host: `localhost:${port}` }] } });
      for (let attempt = 0; attempt < 100; attempt++) {
        const hello = await admin.command({ hello: 1 });
        if (hello.isWritablePrimary && hello.setName === replicaSet) return { uri, close };
        await delay(100);
      }
      throw new Error("The disposable MongoDB replica set never became primary.");
    }
    return { uri, close };
  } catch (error) {
    await close();
    throw error;
  } finally {
    await client?.close();
  }
};
