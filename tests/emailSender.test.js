const assert = require("node:assert/strict");
const test = require("node:test");
const sendgrid = require("@sendgrid/mail");

// This test runs in its own Node worker and uses neither an inherited key nor
// a live provider call. The real wrapper sees only synthetic settings here.
delete process.env.SENDGRID_API_KEY;
delete process.env.SENDGRID_FROM_EMAIL;
const { sendEmail } = require("../src/utils/emailUtils");

const message = { to: "reader@example.invalid", subject: "Fixture subject", text: "Fixture text" };

test("SendGrid sender overrides are optional, trimmed and shared by both mail flows", async (t) => {
  const send = t.mock.method(sendgrid, "send", async () => {});
  await assert.rejects(sendEmail(message), { statusCode: 500, message: "SendGrid API key is not configured" });
  assert.equal(send.mock.callCount(), 0);
  process.env.SENDGRID_API_KEY = "local-fixture-key-never-sent";

  await sendEmail(message);
  const [{ from: fallback }] = send.mock.calls[0].arguments;
  assert.ok(fallback);
  process.env.SENDGRID_FROM_EMAIL = "  ";
  await sendEmail(message, { accountEmailChange: true });
  assert.equal(send.mock.calls[1].arguments[0].from, fallback);

  const replacement = "verified-fixture@example.invalid";
  process.env.SENDGRID_FROM_EMAIL = ` ${replacement} `;
  for (const accountEmailChange of [false, true]) {
    await sendEmail(message, { accountEmailChange });
    assert.deepEqual(send.mock.calls.at(-1).arguments[0], { ...message, from: replacement });
  }
  process.env.SENDGRID_FROM_EMAIL = "malformed-fixture";
  await assert.rejects(sendEmail(message), { statusCode: 500, message: "SendGrid sender email is invalid" });
  assert.equal(send.mock.callCount(), 4);
});
