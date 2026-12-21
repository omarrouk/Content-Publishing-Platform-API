const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const { MongoServerError } = require("mongodb");
const mongoose = require("mongoose");
const { MulterError } = require("multer");
const swaggerSpec = require("../src/config/swagger");
const errorHandler = require("../src/middlewares/errorHandler");
const AppError = require("../src/utils/AppError");

const fixtures = {
  operational: {
    code: 404,
    message: "Fixture not found",
    error: () => new AppError("Fixture not found", 404),
  },
  duplicate: {
    code: 400,
    message: "Duplicate field value: username: taken_fixture. Please use another value!",
    error: () => new MongoServerError({
      code: 11000,
      keyValue: { username: "taken_fixture" },
    }),
  },
  validation: {
    code: 400,
    message: "Invalid input data. Password is too short",
    error() {
      const error = new mongoose.Error.ValidationError();
      error.addError("password", new mongoose.Error.ValidatorError({
        path: "password",
        message: "Password is too short",
      }));
      return error;
    },
  },
  upload: {
    code: 400,
    message: "Unexpected upload field. Please check the field name.",
    error: () => new MulterError("LIMIT_UNEXPECTED_FILE"),
  },
  internal: {
    code: 500,
    error: () => new Error("Synthetic diagnostic"),
  },
  recovery: {
    code: 500,
    error: () => new AppError("Synthetic provider diagnostic", 500),
    privateDetails: true,
  },
};

async function readErrorResponses(mode) {
  const originalMode = process.env.NODE_ENV;
  let server;
  try {
    process.env.NODE_ENV = mode;
    const app = express();
    app.use(express.json());
    app.get("/fixture/:name", (req, res, next) => {
      const fixture = fixtures[req.params.name];
      if (!fixture) return next(new Error("Unknown test fixture"));
      if (fixture.privateDetails) res.locals.hideInternalErrorDetails = true;
      return next(fixture.error());
    });
    app.post("/fixture/json", (_req, res) => res.sendStatus(204));
    app.use(errorHandler);
    server = await new Promise((resolve, reject) => {
      const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
      listener.once("error", reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/fixture`;
    const responses = {};
    for (const name of Object.keys(fixtures)) {
      const res = await fetch(`${base}/${name}`);
      responses[name] = { code: res.status, body: await res.json() };
    }
    const res = await fetch(`${base}/json`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    responses.json = { code: res.status, body: await res.json() };
    return responses;
  } finally {
    if (originalMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalMode;
    if (server) await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test("development and production share an HTTP error contract except for diagnostics", async (t) => {
  t.mock.method(console, "error", () => {});
  const development = await readErrorResponses("development");
  const production = await readErrorResponses("production");

  for (const [name, { code, message }] of Object.entries({ ...fixtures, json: { code: 400 } })) {
    const dev = development[name];
    const prod = production[name];
    assert.equal(dev.code, prod.code, name);
    assert.equal(prod.code, code, name);
    const { stack, ...devPublicFields } = dev.body;
    assert.equal(typeof stack, "string", name);
    assert.deepEqual(Object.keys(devPublicFields).sort(), Object.keys(prod.body).sort(), name);
    assert.deepEqual(Object.keys(prod.body).sort(), ["message", "status"], name);
    assert.equal(dev.body.status, prod.body.status, name);
    assert.equal(prod.body.status, code >= 500 ? "error" : "fail", name);
    assert.equal(typeof dev.body.message, "string", name);
    assert.equal(typeof prod.body.message, "string", name);
    // Only compare message text for operational errors with a public message.
    if (message !== undefined) {
      assert.equal(dev.body.message, prod.body.message, name);
      assert.equal(prod.body.message, message, name);
    }
  }
});

test("Swagger documents production error messages and never includes stack", () => {
  assert.doesNotMatch(JSON.stringify(swaggerSpec), /\bstack\b/);
  const operations = Object.entries(swaggerSpec.paths)
    .filter(([path]) => path.startsWith("/api/v1/"))
    .flatMap(([, operations]) => Object.values(operations));
  for (const { responses } of operations) {
    const { examples } = responses[400].content["application/json"];
    assert.equal(examples.invalidJson.value.message, "Invalid JSON body.");
    assert.equal(examples.invalidRequestSize.value.message, "Invalid request body size.");
    assert.equal(examples.interruptedRequest.value.message, "Request body was interrupted.");
    const serverError = responses[500].$ref
      ? swaggerSpec.components.responses[responses[500].$ref.split("/").at(-1)]
      : responses[500];
    const json = serverError.content["application/json"];
    const examples500 = json.example ? [json.example] : Object.values(json.examples).map(({ value }) => value);
    assert.ok(examples500.some(({ message }) => message === "Something went wrong!"));
    for (const example of examples500) {
      assert.deepEqual(Object.keys(example).sort(), ["message", "status"]);
      assert.equal(example.status, "error");
    }
  }
});


test("Swagger documents public photo availability for GET and HEAD", () => {
  const { get, head } = swaggerSpec.paths["/uploads/{filename}"];
  assert.deepEqual(Object.keys(get.responses).sort(), Object.keys(head.responses).sort());
  assert.equal(get.responses[404].content["application/json"].example.message, "Route Not Found");
  assert.equal(
    get.responses[503].content["application/json"].example.message,
    "Image availability could not be checked.",
  );
  assert.ok(Object.values(head.responses).every((response) => !response.content));
});
