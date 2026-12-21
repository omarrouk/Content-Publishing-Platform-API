const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const { Types } = require("mongoose");
const User = require("../src/models/userModel");
const emailUtils = require("../src/utils/emailUtils");
const controller = require("../src/controllers/emailChangeController");
const validate = require("../src/middlewares/validate");
const errorHandler = require("../src/middlewares/errorHandler");
const { updateProfileSchema } = require("../src/schemas/userSchemas");
const spec = require("../src/config/swagger");

const current = "current@example.test";
const proposed = "new@example.test";
const currentPassword = "FixturePassword2!";
const startRoute = spec.paths["/api/v1/users/me/email-change"].post;
const confirmRoute = spec.paths["/api/v1/users/me/email-change/confirm"].post;

function setupResponse() {
  const result = {};
  const res = {
    locals: {},
    status(code) { result.code = code; return this; },
    json(body) { result.body = body; return this; },
  };
  return { res, result };
}

async function call(handler, userId, body) {
  const { res, result } = setupResponse();
  const req = { user: { id: userId, loggedOutAt: null }, body };
  await handler(req, res, (error) => errorHandler(error, req, res));
  const { stack, ...publicBody } = result.body;
  return { code: result.code, publicBody, stack };
}

function sameResponse(actual, operation, code, example) {
  let payload = operation.responses[code].content["application/json"];
  payload = example ? payload.examples[example].value : payload.example;
  assert.equal(actual.code, code);
  assert.deepEqual(actual.publicBody, payload);
  assert.equal(typeof actual.stack, code < 400 || process.env.NODE_ENV === "production" ? "undefined" : "string");
}

function mailValue(msg) {
  const match = msg.text.match(/^Confirmation value: ([a-f0-9]{64})$/m);
  assert.ok(match, "Expected a fake confirmation message");
  return match[1];
}

test("the old profile field fails the whole validated update and is not advertised", () => {
  const operation = spec.paths["/api/v1/users/me"].patch;
  for (const media of ["application/json", "multipart/form-data"]) {
    assert.equal(operation.requestBody.content[media].schema.properties.email, undefined);
  }
  for (const email of [null, proposed]) {
    const req = { method: "PATCH", body: { firstName: "Unchanged", email }, file: { buffer: Buffer.alloc(0) } };
    const { result, res } = setupResponse();
    validate(updateProfileSchema)(req, res, (error) => {
      assert.ok(error, "Profile must reject email despite stripping other unknown fields");
      errorHandler(error, req, res);
    });
    assert.equal(result.code, 400);
    assert.equal(result.body.message, operation.responses[400].content["application/json"].examples.emailChangeRequired.value.message);
  }
});

test("email change activates only after two fake sends, then eventually needs both proofs", async (t) => {
  const id = new Types.ObjectId();
  const account = { _id: id, email: current, loggedOutAt: null, password: await bcrypt.hash(currentPassword, 4) };
  t.mock.method(User, "findById", () => ({ select: () => ({ read: async () => account }) }));
  const send = t.mock.method(emailUtils, "sendEmail", async () => {});
  const write = t.mock.method(User, "updateOne", async (filter, update) => {
    assert.ok(filter._id.equals(account._id));
    assert.equal(filter.email, current);
    assert.equal(filter.deletedAt, null);
    if (update.$set.pendingEmailChange) {
      assert.equal(send.mock.callCount(), 0);
      account.pendingEmailChange = update.$set.pendingEmailChange;
    } else if (update.$set["pendingEmailChange.ready"]) {
      assert.equal(send.mock.callCount(), 2);
      account.pendingEmailChange.ready = true;
    } else if (update.$unset) {
      assert.equal(update.$set.email, proposed);
      assert.equal(update.$set.resetPasswordToken, null);
      assert.equal(update.$set.resetPasswordTokenExpiredAt, null);
      assert.equal(update.$set.loggedOutAt, undefined);
      assert.equal(update.$unset.pendingEmailChange, 1);
      assert.equal(account.pendingEmailChange.newProof, null);
      assert.ok(filter["pendingEmailChange.oldProof"] === account.pendingEmailChange.oldProof);
      delete account.pendingEmailChange;
      account.email = proposed;
    } else {
      assert.equal(update.$set["pendingEmailChange.newProof"], null);
      assert.ok(filter["pendingEmailChange.newProof"] === account.pendingEmailChange.newProof);
      account.pendingEmailChange.newProof = null;
    }
    return { matchedCount: 1 };
  });
  sameResponse(await call(controller.requestChange, id, { currentPassword: "WrongFixture2!", newEmail: proposed }), startRoute, 401, "currentPassword");
  assert.equal(write.mock.callCount(), 0);
  sameResponse(await call(controller.requestChange, id, { currentPassword, newEmail: proposed }), startRoute, 202);
  assert.equal(account.email, current);
  const calls = send.mock.calls.map(({ arguments: args }) => args[0]);
  assert.deepEqual(calls.map((entry) => entry.to), [current, proposed]);
  assert.ok(!calls[0].text.includes(proposed) && !calls[1].text.includes(current));
  const first = mailValue(calls[1]);
  const last = mailValue(calls[0]);
  assert.ok(first !== last && first !== account.pendingEmailChange.newProof && last !== account.pendingEmailChange.oldProof);
  const privateUser = User.hydrate({ _id: id, email: current, pendingEmailChange: account.pendingEmailChange });
  assert.equal(privateUser.toJSON().pendingEmailChange, undefined);
  sameResponse(await call(controller.confirmChange, id, { confirmation: first }), confirmRoute, 200, "waitingForOther");
  assert.equal(account.email, current);
  sameResponse(await call(controller.confirmChange, id, { confirmation: first }), confirmRoute, 400, "invalidated");
  sameResponse(await call(controller.confirmChange, id, { confirmation: last }), confirmRoute, 200, "changed");
  assert.equal(account.email, proposed);
  sameResponse(await call(controller.confirmChange, id, { confirmation: last }), confirmRoute, 400, "invalidated");
});

test("a failure after one fake send never activates the pending request", async (t) => {
  const id = new Types.ObjectId();
  const account = { _id: id, email: current, loggedOutAt: null, password: await bcrypt.hash(currentPassword, 4) };
  t.mock.method(User, "findById", () => ({ select: () => ({ read: async () => account }) }));
  const store = t.mock.method(User, "updateOne", async (_filter, update) => {
    assert.ok(update.$set.pendingEmailChange);
    account.pendingEmailChange = update.$set.pendingEmailChange;
    return { matchedCount: 1 };
  });
  const send = t.mock.method(emailUtils, "sendEmail", async (message) => {
    if (message.to === proposed) throw new Error("Inert provider diagnostic");
  });
  sameResponse(await call(controller.requestChange, id, { currentPassword, newEmail: proposed }), startRoute, 500);
  assert.equal(send.mock.callCount(), 2);
  assert.equal(store.mock.callCount(), 1);
  assert.equal(account.pendingEmailChange.ready, false);
  assert.equal(account.email, current);
  const first = mailValue(send.mock.calls[0].arguments[0]);
  sameResponse(await call(controller.confirmChange, id, { confirmation: first }), confirmRoute, 400, "invalidated");
});
