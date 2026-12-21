const test = require("node:test");
const assert = require("node:assert/strict");
const { Error: { CastError } } = require("mongoose");
const app = require("../src/app");
const swaggerSpec = require("../src/config/swagger");
const errorHandler = require("../src/middlewares/errorHandler");
const AppError = require("../src/utils/AppError");

function checkResponse(t, mode, error, locals = {}) {
  const originalMode = process.env.NODE_ENV;
  t.after(() => {
    if (originalMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalMode;
  });

  if (mode === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = mode;

  t.mock.method(console, "error", () => {});
  const reply = {};
  const res = {
    locals,
    status(code) {
      reply.code = code;
      return this;
    },
    json(body) {
      reply.body = body;
      return this;
    },
  };

  errorHandler(error, {}, res, () => assert.fail("Expected a JSON response"));
  return reply;
}

for (const [label, mode] of [["unset", undefined], ["test", "test"], ["production", "production"]]) {
  const isProd = mode === "production";

  test(`NODE_ENV=${label}: returns a 404 with diagnostics only outside production`, (t) => {
    const error = new AppError("Route Not Found", 404);
    const reply = checkResponse(t, mode, error);
    assert.deepEqual(reply, {
      code: 404,
      body: isProd
        ? { status: "fail", message: "Route Not Found" }
        : { status: "fail", message: "Route Not Found", stack: error.stack },
    });
  });

  test(`NODE_ENV=${label}: returns a 500 with diagnostics only outside production`, (t) => {
    const error = new Error("Internal diagnostic");
    const reply = checkResponse(t, mode, error);
    assert.deepEqual(reply, {
      code: 500,
      body: isProd
        ? { status: "error", message: "Something went wrong!" }
        : { status: "error", message: error.message, stack: error.stack },
    });
  });
}

test("explicit development mode still includes diagnostic details", (t) => {
  const error = new Error("Internal diagnostic");
  const reply = checkResponse(t, "development", error);
  assert.deepEqual(reply, {
    code: 500,
    body: { status: "error", message: error.message, stack: error.stack },
  });
});

for (const mode of ["production", "development"]) {
  test(`${mode}: maps database casts to the same 400`, (t) => {
    const error = new CastError("ObjectId", "fixture", "publisher");
    const reply = checkResponse(t, mode, error);
    assert.deepEqual(reply, {
      code: 400,
      body: {
        status: "fail",
        message: "Invalid publisher: fixture.",
        ...(mode === "development" ? { stack: error.stack } : {}),
      },
    });
  });

  test(`${mode}: private recovery failures keep HTTP 500 before other mappings`, (t) => {
    const error = new AppError("Synthetic private diagnostic", 400);
    const reply = checkResponse(t, mode, error, { hideInternalErrorDetails: true });
    assert.deepEqual(reply, {
      code: 500,
      body: mode === "production"
        ? { status: "error", message: "Something went wrong!" }
        : { status: "error", message: error.message, stack: error.stack },
    });
  });

  test(`${mode}: unrecognized internal status hints stay 500`, (t) => {
    const error = Object.assign(new Error("Synthetic internal failure"), { statusCode: 409 });
    const reply = checkResponse(t, mode, error);
    assert.deepEqual(reply, {
      code: 500,
      body: mode === "production"
        ? { status: "error", message: "Something went wrong!" }
        : { status: "error", message: error.message, stack: error.stack },
    });
  });

  test(`${mode}: application JSON parser responses follow the Swagger contract`, async (t) => {
    const originalMode = process.env.NODE_ENV;
    process.env.NODE_ENV = mode;
    t.after(() => {
      if (originalMode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalMode;
    });

    const route = "/api/v1/users/login";
    const { responses } = swaggerSpec.paths[route].post;
    const server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
      instance.once("error", reject);
    });
    t.after(() => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }));
    const url = `http://127.0.0.1:${server.address().port}${route}`;

    for (const [status, exampleName, body, extraHeaders] of [
      [400, "invalidJson", "{", {}],
      [413, null, JSON.stringify({ text: "x".repeat(100 * 1024) }), {}],
      [415, "charset", "{}", { "content-type": "application/json; charset=iso-8859-1" }],
      [415, "encoding", "{}", { "content-encoding": "unknown-fixture" }],
    ]) {
      const response = responses[status];
      const documented = response.$ref
        ? swaggerSpec.components.responses[response.$ref.split("/").at(-1)]
        : response;
      const json = documented.content["application/json"];
      const expected = exampleName ? json.examples[exampleName].value : json.example;
      const reply = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...extraHeaders },
        body,
        signal: AbortSignal.timeout(5000),
      });
      assert.equal(reply.status, status, exampleName ?? "request size limit");
      const payload = await reply.json();
      if (mode === "production") {
        assert.deepEqual(payload, expected);
      } else {
        const { message, stack, ...publicFields } = payload;
        assert.deepEqual(publicFields, { status: expected.status });
        assert.equal(typeof message, "string");
        assert.notEqual(message, expected.message);
        assert.equal(typeof stack, "string");
        assert.ok(stack.includes(message));
      }
    }
  });
}
