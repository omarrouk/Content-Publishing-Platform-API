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
  const issuedAt = 1_800_000_000_000;
  const clock = t.mock.method(Date, "now", () => issuedAt);
  const save = t.mock.fn(async () => {});
  const user = { email: knownEmail, username: "test-reader", save };
  const find = t.mock.method(User, "findOne", async ({ email }) =>
    email === knownEmail ? user : null,
  );
  const send = t.mock.method(emailUtils, "sendEmail", async () => {
    assert.equal(save.mock.callCount(), 1);
    clock.mock.mockImplementation(() => issuedAt + 20_000);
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
  assert.equal(user.resetPasswordTokenExpiredAt, issuedAt + 10 * 60 * 1000);
  assert.match(email.text, /expires 10 minutes after it was issued, not after the email arrives/);
  assert.match(email.text, /open Swagger at \/api-docs/);
  assert.match(email.text, /POST \/api\/v1\/users\/reset-password/);
  assert.match(email.text, /In the JSON request body, paste your token into resetToken and enter your new password in newPassword/);
  assert.match(email.text, /Keep the token out of the request URL/);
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
        body: mode === "production"
          ? { status: "error", message: "Something went wrong!" }
          : { status: "error", message: internalError.message, stack: internalError.stack },
      });
      assert.equal(log.mock.callCount(), 0);
      assert.equal(send.mock.callCount(), stage === "email" ? 1 : 0);
    });
  }
}

test("password reset accepts the credential only from the JSON body", async (t) => {
  const app = require("../src/app");
  const swagger = require("../src/config/swagger");
  const route = "/api/v1/users/reset-password";
  const operation = swagger.paths[route].post;
  const contract = operation.requestBody.content["application/json"].schema;
  assert.match(operation.description, /expires 10 minutes after the server issues it/);
  assert.equal(operation.parameters, undefined);
  assert.equal(operation.requestBody.required, true);
  assert.deepEqual(new Set(contract.required), new Set(["resetToken", "newPassword"]));
  assert.equal(contract.properties.resetToken.type, "string");
  assert.equal(contract.properties.newPassword.type, "string");
  const examples = operation.responses[400].content["application/json"].examples;

  const resetToken = "synthetic-reset-fixture";
  const newPassword = "SyntheticFixture1!";
  const fixtureDigest = crypto.createHash("sha256").update(resetToken).digest("hex");
  const checkedAt = 1_800_000_000_617;
  t.mock.method(Date, "now", () => checkedAt);
  const save = t.mock.fn(async () => {});
  const account = {
    resetPasswordToken: fixtureDigest,
    resetPasswordTokenExpiredAt: new Date(checkedAt + 60_000),
    $inc: (name, amount) => { assert.equal(name, "sessionGeneration"); assert.equal(amount, 1); },
    save,
  };
  const find = t.mock.method(User, "findOne", ({ resetPasswordToken }) => ({
    select: async () => resetPasswordToken === fixtureDigest ? account : null,
  }));

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const request = async (body, query = "", contentType = "application/json") => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${route}${query}`, {
      method: "POST",
      headers: contentType ? { "content-type": contentType } : {},
      body: body === undefined || typeof body === "string" ? body : JSON.stringify(body),
    });
    return { code: response.status, body: await response.json() };
  };
  const expect400 = (response, example) => {
    const { stack, ...publicBody } = response.body;
    assert.equal(response.code, 400);
    assert.deepEqual(publicBody, examples[example].value);
    assert.equal(typeof stack, process.env.NODE_ENV === "production" ? "undefined" : "string");
  };

  expect400(await request(undefined, "", null), "missingBody");
  expect400(await request(undefined), "emptyBody");
  expect400(await request({}), "emptyBody");
  expect400(await request("resetToken=fixture", "", "application/x-www-form-urlencoded"), "missingBody");
  expect400(await request({ newPassword }), "missingResetToken");
  expect400(await request({ newPassword }, "?resetToken=synthetic-reset-fixture"), "missingResetToken");
  expect400(await request({ resetToken: "   ", newPassword }), "missingResetToken");
  expect400(await request({ resetToken: [], newPassword }), "invalidResetTokenType");
  expect400(await request({ resetToken }), "missingPassword");
  expect400(await request({ resetToken, newPassword: "short" }), "shortPassword");
  assert.equal(find.mock.callCount(), 0);
  assert.equal(save.mock.callCount(), 0);

  expect400(await request({ resetToken: "another-fixture", newPassword }), "invalidResetToken");
  expect400(await request({ resetToken: ` ${resetToken} `, newPassword }), "invalidResetToken");
  for (const deadline of [null, new Date(NaN), new Date(checkedAt - 1), new Date(checkedAt)]) {
    account.resetPasswordTokenExpiredAt = deadline;
    expect400(await request({ resetToken, newPassword }), "expiredResetToken");
  }
  assert.equal(save.mock.callCount(), 0);

  account.resetPasswordTokenExpiredAt = new Date(checkedAt + 1);
  const success = await request({ resetToken, newPassword }, "?resetToken=ignored-query-fixture");
  assert.deepEqual(success, {
    code: 200,
    body: operation.responses[200].content["application/json"].example,
  });
  assert.equal(save.mock.callCount(), 1);
  assert.equal(account.password, newPassword);
  assert.equal(account.resetPasswordToken, null);
  assert.equal(account.resetPasswordTokenExpiredAt, null);
});

test("reset saves the password and consumes the expected recovery record together", async (t) => {
  const { resetMyPassword } = require("../src/controllers/authcontroller");
  const { Types } = require("mongoose");
  const swagger = require("../src/config/swagger");
  const resetOperation = swagger.paths["/api/v1/users/reset-password"].post;
  const resetToken = "synthetic-conditional-save-fixture";
  const newPassword = "SyntheticFixture2!";
  const fingerprint = crypto.createHash("sha256").update(resetToken).digest("hex");
  const expiresAt = new Date(Date.now() + 60_000);
  const id = new Types.ObjectId();
  const storedUser = {
    _id: id,
    username: "conditional_fixture",
    email: "conditional-fixture@example.test",
    firstName: "Fixture",
    lastName: "Reader",
    resetPasswordToken: fingerprint,
    resetPasswordTokenExpiredAt: expiresAt,
    deletedAt: null,
  };
  t.mock.method(User, "findOne", () => ({ select: async () => User.hydrate(storedUser) }));
  let matchedCount = 1;
  const write = t.mock.method(User.collection, "updateOne", async (filter, update) => {
    assert.ok(filter._id.equals(id));
    assert.equal(filter.deletedAt, null);
    assert.ok(filter.resetPasswordToken === fingerprint, "Write is missing the expected recovery value");
    assert.deepEqual(filter.resetPasswordTokenExpiredAt, expiresAt);
    assert.deepEqual(filter.$expr, { $gt: ["$resetPasswordTokenExpiredAt", "$$NOW"] });
    assert.equal(update.$set.resetPasswordToken, null);
    assert.equal(update.$set.resetPasswordTokenExpiredAt, null);
    assert.ok(update.$set.loggedOutAt instanceof Date);
    assert.equal(update.$inc.sessionGeneration, 1);
    assert.ok(typeof update.$set.password === "string" && update.$set.password !== newPassword, "Password save hook did not run");
    return { acknowledged: true, matchedCount, modifiedCount: matchedCount };
  });
  async function reset(password) {
    const reply = {};
    const req = { body: { resetToken, newPassword: password } };
    const res = {
      locals: {},
      status(code) { reply.code = code; return this; },
      json(body) { reply.body = body; return this; },
    };
    await resetMyPassword(req, res, (error) => errorHandler(error, req, res));
    return reply;
  }

  const denied = await reset("alllowercase");
  assert.equal(denied.code, 400);
  assert.equal(write.mock.callCount(), 0, "Validation must run before writing");
  assert.deepEqual(await reset(newPassword), {
    code: 200,
    body: resetOperation.responses[200].content["application/json"].example,
  });
  assert.equal(write.mock.callCount(), 1);

  matchedCount = 0;
  const missed = await reset(newPassword);
  assert.equal(missed.code, 400);
  const { stack, ...publicBody } = missed.body;
  assert.deepEqual(publicBody, resetOperation.responses[400].content["application/json"].examples.invalidResetToken.value);
  assert.equal(typeof stack, process.env.NODE_ENV === "production" ? "undefined" : "string");
  assert.ok(!JSON.stringify(missed.body).includes(fingerprint), "Conditional no-match must not reveal the write filter");
  assert.equal(write.mock.callCount(), 2, "A failed condition must not trigger a retry");
});

test("recovery mail logs a fixed event instead of provider details", async (t) => {
  const sendgrid = require("@sendgrid/mail");
  const configured = process.env.SENDGRID_API_KEY;
  process.env.SENDGRID_API_KEY = "inert-in-process-fixture";
  t.after(() => {
    if (configured === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = configured;
  });
  const record = t.mock.method(console, "error", () => {});
  const providerError = new Error("Synthetic provider failure");
  providerError.response = { body: { marker: "inert-provider-detail" } };
  const send = t.mock.method(sendgrid, "send", async () => { throw providerError; });
  const user = { email: knownEmail, save: async () => {} };
  t.mock.method(User, "findOne", async () => user);

  const reply = await requestReset({ email: knownEmail }, (error, req, res) =>
    errorHandler(error, req, res),
  );
  assert.equal(send.mock.callCount(), 1);
  assert.deepEqual(record.mock.calls.map(({ arguments: args }) => args), [
    ["PASSWORD_RECOVERY_MAIL_PROVIDER_FAILED"],
  ]);
  const { stack, ...publicBody } = reply.body;
  const production = process.env.NODE_ENV === "production";
  assert.deepEqual({ code: reply.code, body: publicBody }, {
    code: 500,
    body: { status: "error", message: production ? "Something went wrong!" : providerError.message },
  });
  assert.equal(typeof stack, production ? "undefined" : "string");
});

test("unexpected password reset failures change only the production log entry", async (t) => {
  const { resetMyPassword } = require("../src/controllers/authcontroller");
  const record = t.mock.method(console, "error", () => {});
  const storageError = new Error("Synthetic storage failure");
  storageError.info = { marker: "inert-storage-detail" };
  const fixture = "synthetic-unexpected-storage-fixture";
  let stage = "lookup";
  const fingerprint = crypto.createHash("sha256").update(fixture).digest("hex");
  const user = {
    resetPasswordToken: fingerprint,
    resetPasswordTokenExpiredAt: new Date(Date.now() + 60_000),
    $inc: () => {},
    save: async () => { throw storageError; },
  };
  t.mock.method(User, "findOne", () => ({ select: async () => {
    if (stage === "lookup") throw storageError;
    if (stage === "save") return user;
    return null;
  } }));
  const request = async () => {
    const reply = {};
    const req = { body: { resetToken: fixture, newPassword: "SyntheticFixture3!" } };
    const res = {
      locals: {},
      status(code) { reply.code = code; return this; },
      json(body) { reply.body = body; return this; },
    };
    await resetMyPassword(req, res, (error) => errorHandler(error, req, res));
    return reply;
  };
  const production = process.env.NODE_ENV === "production";
  for (const failedStage of ["lookup", "save"]) {
    stage = failedStage;
    assert.deepEqual(await request(), {
      code: 500,
      body: production
        ? { status: "error", message: "Something went wrong!" }
        : { status: "error", message: storageError.message, stack: storageError.stack },
    });
  }
  stage = "notFound";
  const known = await request();
  assert.equal(known.code, 400);
  assert.equal(known.body.message, "reset token is invalid");
  assert.deepEqual(record.mock.calls.map(({ arguments: args }) => args), production ? [
    ["PASSWORD_RECOVERY_RESET_FAILED"],
    ["PASSWORD_RECOVERY_RESET_FAILED"],
  ] : []);
});
