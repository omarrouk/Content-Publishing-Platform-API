const test = require("node:test");
const assert = require("node:assert/strict");
const { listCommentsSchema } = require("../src/schemas/commentSchemas");

const cursor = "2026-09-01T10:00:00.000Z_66a1f0d8a2c6d5d8f1e9a555";

test("comment listing schema uses bounded paging and parses a canonical cursor", () => {
  const { query } = listCommentsSchema;
  assert.deepEqual(query.validate({}).value, { limit: 10 });
  assert.deepEqual(query.validate({ limit: "100", cursor }).value, {
    limit: 100, cursor: { createdAt: new Date("2026-09-01T10:00:00.000Z"), id: "66a1f0d8a2c6d5d8f1e9a555" },
  });
  for (const limit of [0, 101, "1.5", ["1", "2"]]) assert.ok(query.validate({ limit }).error);
  for (const bad of ["", cursor.replace("09-01", "09-31"), cursor.replace("555", "ggg"), [cursor, cursor]]) {
    assert.equal(query.validate({ cursor: bad }).error.message, "Provide a valid cursor");
  }
});
