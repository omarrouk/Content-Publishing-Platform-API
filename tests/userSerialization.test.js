const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const User = require("../src/models/userModel");

const accountId = new Types.ObjectId("66a1f0d8a2c6d5d8f1e9a111");
const recoveryFixtures = [
  ["null", null, null],
  ["populated", "fixture-internal-state", new Date("2026-08-01T10:00:00.000Z")],
];

for (const [name, token, expiresAt] of recoveryFixtures) {
  test(`user JSON omits ${name} recovery fields without changing the document`, () => {
    const user = User.hydrate({
      _id: accountId,
      username: "fixture_user",
      email: "fixture@example.invalid",
      resetPasswordToken: token,
      resetPasswordTokenExpiredAt: expiresAt,
    });
    const before = user.toObject();

    const response = JSON.parse(JSON.stringify({ user })).user;

    assert.equal(Object.hasOwn(response, "resetPasswordToken"), false);
    assert.equal(Object.hasOwn(response, "resetPasswordTokenExpiredAt"), false);
    assert.equal(response._id, String(accountId));
    assert.equal(response.username, "fixture_user");
    assert.equal(response.email, "fixture@example.invalid");
    assert.deepEqual(user.toObject(), before);
  });
}
