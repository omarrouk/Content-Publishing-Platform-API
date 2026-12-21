const assert = require("node:assert/strict");
const http = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");
const test = require("node:test");
const express = require("express");
const multer = require("multer");
const { multipartLimits, multipartStream } = require("../src/middlewares/multipartEnvelope");
const errorHandler = require("../src/middlewares/errorHandler");

const boundary = "project-form-boundary";
const contentType = `multipart/form-data; boundary=${boundary}`;
const normalForm = (text) => Buffer.from(
  `--${boundary}\r\nContent-Disposition: form-data; name="text"\r\n\r\n${text}\r\n--${boundary}--\r\n`,
);

async function fixture(t, maxBytes, underlyingLimits = {}, allowPhoto = false) {
  const app = express();
  const upload = multer({ limits: multipartLimits(maxBytes, underlyingLimits), streamHandler: multipartStream(maxBytes) });
  let finished = 0;
  app.post("/", allowPhoto ? upload.single("photo") : upload.none(), (req, res) => {
    finished++;
    res.status(200).json({ text: req.body.text, ...(allowPhoto ? { fileSize: req.file?.size } : {}) });
  });
  app.use(errorHandler);
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  function send(body, streamed = false) {
    return new Promise((resolve, reject) => {
      const headers = { "content-type": contentType };
      if (!streamed) headers["content-length"] = body.length;
      const req = http.request({ port: server.address().port, host: "127.0.0.1", method: "POST", headers }, (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString()) }));
      });
      req.setTimeout(3000, () => req.destroy(new Error("Multipart fixture timed out")));
      req.on("error", reject);
      if (!streamed) return req.end(body);
      req.write(body.subarray(0, Math.floor(body.length / 2)));
      req.end(body.subarray(Math.floor(body.length / 2)));
    });
  }
  function abort(body) {
    return new Promise((resolve) => {
      const req = http.request({ port: server.address().port, host: "127.0.0.1", method: "POST",
        headers: { "content-type": contentType } });
      req.once("error", resolve);
      req.write(body, () => setTimeout(() => req.destroy(), 15));
    });
  }
  return { send, abort, completed: () => finished };
}

test("the complete multipart envelope is inclusive for declared length and ordinary streaming", async (t) => {
  const good = normalForm("a normal text");
  const form = await fixture(t, good.length);
  for (const streamed of [false, true]) {
    assert.deepEqual(await form.send(good, streamed), { status: 200, body: { text: "a normal text" } });
    const rejected = await form.send(normalForm("a normal text!"), streamed);
    assert.equal(rejected.status, 413);
    assert.equal(rejected.body.status, "fail");
    assert.equal(rejected.body.message, "Multipart request is too large.");
    assert.equal(typeof rejected.body.stack, process.env.NODE_ENV === "production" ? "undefined" : "string");
  }
  assert.equal(form.completed(), 2);
});

test("existing per-field upload errors still return 400 below the whole-body cap", async (t) => {
  const form = await fixture(t, 2048, { fieldSize: 5 });
  for (const streamed of [false, true]) {
    const rejected = await form.send(normalForm("normal text"), streamed);
    assert.equal(rejected.status, 400);
    assert.match(rejected.body.message, /Upload text field is too large/);
    assert.deepEqual(await form.send(normalForm("hello"), streamed), { status: 200, body: { text: "hello" } });
  }
  assert.equal(form.completed(), 2);
});


test("rejecting a file-bearing body or a cancelled request does not invoke the upload handler", async (t) => {
  const photoBody = (text) => Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="fixture.png"\r\nContent-Type: image/png\r\n\r\nfixture-data\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="text"\r\n\r\n${text}\r\n--${boundary}--\r\n`,
  );
  const good = photoBody("hello");
  const form = await fixture(t, good.length, {}, true);
  const cuts = await form.send(photoBody("hello!"), true);
  assert.equal(cuts.status, 413);
  assert.equal(form.completed(), 0);
  await form.abort(good.subarray(0, 80));
  await delay(30);
  assert.equal(form.completed(), 0);
  assert.deepEqual(await form.send(good, true), { status: 200, body: { text: "hello", fileSize: 12 } });
  assert.equal(form.completed(), 1);
});
