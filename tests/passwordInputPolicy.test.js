const test = require("node:test");
const assert = require("node:assert/strict");
const User = require("../src/models/userModel");
const auth = require("../src/schemas/authSchemas");
const users = require("../src/schemas/userSchemas");

const account = {
  username: "password_policy_fixture",
  firstName: "Test",
  lastName: "Reader",
  email: "password-policy@example.test",
};
const pass = " \tGoodFixture9! مرحبا 🐈  ";
const prefix = " Ab9!Fixture";
const suffix = " ";
const remaining = 72 - Buffer.byteLength(prefix + suffix, "utf8");
const atLimit = `${prefix}${"é".repeat(Math.floor(remaining / 2))}${"z".repeat(remaining % 2)}${suffix}`;
const aboveLimit = `Ab9!Fixture-${"猫".repeat(22)}`;

const fields = [
  [auth.signupSchema, "password", (password) => ({ ...account, password })],
  [auth.loginSchema, "password", (password) => ({ email: account.email, password })],
  [auth.resetPasswordSchema, "newPassword", (newPassword) => ({ resetToken: "inert-test-fixture", newPassword })],
  [users.changePasswordSchema, "currentPassword", (currentPassword) => ({ currentPassword, newPassword: pass })],
  [users.changePasswordSchema, "newPassword", (newPassword) => ({ currentPassword: pass, newPassword })],
  [users.requestEmailChangeSchema, "currentPassword", (currentPassword) => ({ currentPassword, newEmail: "new@example.test" })],
];

test("password fields preserve exact whitespace and Unicode, including an exactly 72-byte password", () => {
  assert.equal(Buffer.byteLength(atLimit, "utf8"), 72);
  for (const [schema, field, form] of fields) {
    for (const password of [pass, atLimit]) {
      const { error, value } = schema.validate(form(password));
      assert.ifError(error);
      assert.equal(value[field], password);
    }
  }
});

test("password fields use UTF-8 bytes, while surrounding whitespace cannot satisfy the existing minimum", () => {
  assert.ok(aboveLimit.length < 72 && Buffer.byteLength(aboveLimit, "utf8") > 72);
  for (const [schema, field, form] of fields) {
    const label = field === "currentPassword" ? "Current password" : "Password";
    assert.equal(schema.validate(form(aboveLimit)).error.details[0].message, `${label} must not exceed 72 UTF-8 bytes`);
    assert.equal(schema.validate(form("   Ab9!  ")).error.details[0].message, `${label} must be at least 8 characters long`);
  }
});

test("the model guards raw password writes and does not count outer spaces toward strength", () => {
  const valid = new User({ ...account, password: atLimit });
  assert.equal(valid.password, atLimit);
  assert.ifError(valid.validateSync());
  const excess = new User({ ...account, password: aboveLimit });
  assert.equal(excess.validateSync().errors.password.message, "Password must not exceed 72 UTF-8 bytes");
  const weak = new User({ ...account, password: " StrongButNoSymbol9 " });
  assert.match(weak.validateSync().errors.password.message, /uppercase letters, lowercase letters, numbers, and symbols/);
});
