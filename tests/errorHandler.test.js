const test = require("node:test");
const assert = require("node:assert/strict");
const errorHandler = require("../src/middlewares/errorHandler");
const AppError = require("../src/utils/AppError");

function checkResponse(t, mode, error) {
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
  test(`NODE_ENV=${label}: preserves a clean 404 response`, (t) => {
    const reply = checkResponse(t, mode, new AppError("Route Not Found", 404));
    assert.deepEqual(reply, {
      code: 404,
      body: { status: "fail", message: "Route Not Found" },
    });
  });

  test(`NODE_ENV=${label}: returns a generic 500 response`, (t) => {
    const reply = checkResponse(t, mode, new Error("Internal diagnostic"));
    assert.deepEqual(reply, {
      code: 500,
      body: { status: "error", message: "Something went wrong!" },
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
