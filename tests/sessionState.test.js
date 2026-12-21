const assert = require("node:assert/strict");
const test = require("node:test");
const User = require("../src/models/userModel");
const { sessionPayload, isCurrentSession, sessionInvalidationUpdate } = require("../src/utils/sessionState");

const time = 1_600_000_000_617;
const iat = Math.floor(time / 1000);

test("an invalidation distinguishes two ordinary sessions issued in the same second", () => {
  const before = { sessionGeneration: 3, loggedOutAt: new Date(time - 700) };
  const current = { sessionGeneration: 4, loggedOutAt: new Date(time) };
  const old = { ...sessionPayload(before), iat };
  const fresh = { ...sessionPayload(current), iat };
  assert.equal(isCurrentSession(old, current), false);
  assert.equal(isCurrentSession(fresh, current), true);
  assert.equal(isCurrentSession(fresh, { ...current, sessionGeneration: 5 }), false);
});

test("legacy sessions keep the time check until the next account invalidation", () => {
  const initial = { loggedOutAt: null };
  const revokedLongBefore = { loggedOutAt: new Date(time - 1700) };
  const alreadyRevoked = { loggedOutAt: new Date(time) };
  assert.equal(isCurrentSession({ iat }, initial), true);
  assert.equal(isCurrentSession({ iat }, revokedLongBefore), true);
  assert.equal(isCurrentSession({ iat }, alreadyRevoked), false);
  assert.equal(isCurrentSession({ iat }, { ...initial, sessionGeneration: 1 }), false);
});

test("new sessions notice a moved legacy cutoff and don't appear in User JSON", () => {
  const account = User.hydrate({ sessionGeneration: 6, loggedOutAt: new Date(time) });
  const minted = { ...sessionPayload(account), iat };
  assert.equal(isCurrentSession(minted, account), true);
  assert.equal(isCurrentSession(minted, { sessionGeneration: 6, loggedOutAt: new Date(time + 1) }), false);
  assert.equal(isCurrentSession({ iat, sessionGeneration: 6 }, account), false);
  assert.equal(account.toJSON().sessionGeneration, undefined);
  const update = sessionInvalidationUpdate();
  assert.deepEqual(update.$inc, { sessionGeneration: 1 });
  assert.equal(typeof update.$set.loggedOutAt, "number");
});
