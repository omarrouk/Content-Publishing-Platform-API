const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { forgotMyPassword } = require("../src/controllers/authcontroller");
const errorHandler = require("../src/middlewares/errorHandler");
const User = require("../src/models/userModel");
const emailUtils = require("../src/utils/emailUtils");
const AppError = require("../src/utils/AppError");

const knownEmail = "reader@example.test";
const unknownEmail = "unknown@example.test";
const expectedResponse = {
  status: "success",
  message: "If an account exists for this email, password reset instructions will be sent.",
};

async function requestReset(body, handleError = (err) => { throw err; }) {
  const reply = {};
  const req = { body };
  const res = {
    locals: {},
    status(code) {
      reply.code = code;
      return this;
    },
    json(payload) {
      reply.body = payload;
      return this;
    },
  };
  await forgotMyPassword(req, res, (err) => handleError(err, req, res));
  return reply;
}

test("known and unknown emails get the same 200 response with no account or token fields", async (t) => {
  const save = t.mock.fn(async () => {});
  const user = { email: knownEmail, username: "test-reader", save };
  const find = t.mock.method(User, "findOne", async ({ email }) =>
    email === knownEmail ? user : null,
  );
  const send = t.mock.method(emailUtils, "sendEmail", async () => {
    assert.equal(save.mock.callCount(), 1);
  });

  const known = await requestReset({ email: knownEmail });
  assert.deepEqual(known, { code: 200, body: expectedResponse });
  assert.equal(save.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 1);
  const [email] = send.mock.calls[0].arguments;
  assert.equal(email.to, knownEmail);
  assert.equal(email.subject, "Reset Password - Content Publishing Platform");
  const tokenLine = email.text.match(/^Your one-time reset token: ([a-f0-9]{64})$/m);
  assert.ok(tokenLine);
  const [, token] = tokenLine;
  assert.equal(user.resetPasswordToken, crypto.createHash("sha256").update(token).digest("hex"));
  assert.match(email.text, /open Swagger at \/api-docs/);
  assert.match(email.text, /POST \/api\/v1\/users\/reset-password/);
  assert.match(email.text, /paste the token into the resetToken field/i);
  assert.match(email.text, /JSON request body, replace the newPassword example/);
  assert.doesNotMatch(email.text, /reset-password\?|https?:\/\//);

  const unknown = await requestReset({ email: unknownEmail });
  assert.deepEqual(unknown, known);
  assert.deepEqual(find.mock.calls.map(({ arguments: args }) => args[0]), [
    { email: knownEmail },
    { email: unknownEmail },
  ]);
  assert.equal(save.mock.callCount(), 1);
  assert.equal(send.mock.callCount(), 1);
});

test("an omitted email still fails with 400 before database or mail calls", async (t) => {
  const find = t.mock.method(User, "findOne", async () => null);
  const send = t.mock.method(emailUtils, "sendEmail", async () => {});
  const reply = await requestReset({}, (err, req, res) => {
    return errorHandler(err, req, res, () => assert.fail("Expected a JSON response"));
  });

  assert.equal(reply.code, 400);
  assert.equal(reply.body.status, "fail");
  assert.equal(find.mock.callCount(), 0);
  assert.equal(send.mock.callCount(), 0);
});

const recoveryFailures = [
  ["lookup", () => new Error("Synthetic lookup failure")],
  ["save", () => Object.assign(new Error("Synthetic validation failure"), {
    name: "ValidationError",
    errors: { field: new Error("Synthetic field diagnostic") },
  })],
  ["email", () => new AppError("Synthetic provider diagnostic", 500)],
];

for (const [label, mode] of [
  ["development", "development"],
  ["production", "production"],
  ["test", "test"],
  ["unset", undefined],
]) {
  for (const [stage, makeError] of recoveryFailures) {
    test(`${label}: ${stage} failure follows recovery error policy`, async (t) => {
      const originalMode = process.env.NODE_ENV;
      t.after(() => {
        if (originalMode === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = originalMode;
      });
      if (mode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = mode;
      const log = t.mock.method(console, "error", () => {});

      const internalError = makeError();
      const failAt = (current) => {
        if (current === stage) throw internalError;
      };
      const user = { email: knownEmail, save: async () => failAt("save") };
      t.mock.method(User, "findOne", async () => {
        failAt("lookup");
        return user;
      });
      const send = t.mock.method(emailUtils, "sendEmail", async () => failAt("email"));

      const reply = await requestReset({ email: knownEmail }, (err, req, res) => {
        assert.equal(err, internalError);
        return errorHandler(err, req, res, () => assert.fail("Expected a JSON response"));
      });

      assert.deepEqual(reply, {
        code: 500,
        body: mode === "development"
          ? { status: "error", message: internalError.message, stack: internalError.stack }
          : { status: "error", message: "Something went wrong!" },
      });
      assert.equal(log.mock.callCount(), 0);
      assert.equal(send.mock.callCount(), stage === "email" ? 1 : 0);
    });
  }
}
