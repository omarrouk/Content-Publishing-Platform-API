const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const User = require("../src/models/userModel");
const Post = require("../src/models/postModel");
const Comment = require("../src/models/commentModel");

module.exports = async function commentListing({ base, request, spec, owner }) {
  const route = "/api/v1/posts";
  const path = (post) => `${route}/${post.id}/comments`;
  const options = { token: owner.token };
  const retired = await User.create({
    username: "retired_commenter", email: "retired_commenter@example.invalid", firstName: "Retired", lastName: "Fixture",
    password: "LocalFixture8!", deletedAt: new Date(),
  });
  const [post, other, hidden, deleted] = await Post.create([
    { publisher: owner.user._id, text: "Fixture discussion" },
    { publisher: owner.user._id, text: "Another visible fixture" },
    { publisher: retired.id, text: "Hidden author's fixture" },
    { publisher: owner.user._id, text: "Deleted parent fixture", deletedAt: new Date() },
  ]);
  const listed = path(post);
  const specOperation = spec.paths[`${route}/{id}/comments`].get;
  const id = (suffix) => new Types.ObjectId(`60a1f0d8a2c6d5d8f1e9a${suffix}`);
  const tied = new Date("2020-01-02T00:00:00.000Z");
  const older = new Date("2020-01-01T00:00:00.000Z");
  const fixture = (suffix, parent, createdAt, extras = {}) => ({
    _id: id(suffix), post: parent.id, publisher: owner.user._id, text: `Fixture comment ${suffix}`, createdAt, ...extras,
  });
  await Comment.create([
    fixture("009", post, tied),
    fixture("008", post, tied, { deletedAt: new Date() }),
    fixture("007", post, tied, { publisher: retired.id }),
    fixture("006", post, tied, { publisher: new Types.ObjectId() }),
    fixture("005", post, tied, { editedAt: new Date("2020-01-02T00:10:00.000Z") }),
    fixture("004", post, tied),
    fixture("003", post, older),
    fixture("002", hidden, tied),
    fixture("001", deleted, tied),
  ]);
  await Comment.init();
  const indexes = await Comment.listIndexes();
  assert.ok(indexes.some(({ key }) => JSON.stringify(key) === JSON.stringify({ post: 1, deletedAt: 1, createdAt: -1, _id: -1 })));

  for (const [query, example] of [["?limit=101", "invalidLimit"], ["?cursor=not-a-cursor", "invalidCursor"],
    ["?cursor=2020-02-31T00:00:00.000Z_60a1f0d8a2c6d5d8f1e9a005", "invalidCursor"], ["?cursor=one&cursor=two", "invalidCursor"]]) {
    const result = await request("GET", listed + query, { ...options, status: 400 });
    assert.equal(result.message, specOperation.responses[400].content["application/json"].examples[example].value.message);
  }
  await request("GET", `${route}/invalid/comments`, { ...options, status: 400 });
  await request("GET", listed, { status: 401 });
  await request("GET", listed, { token: "malformed", status: 401 });
  for (const bad of [hidden, deleted, { id: new Types.ObjectId().toString() }]) {
    const missing = await request("GET", path(bad), { ...options, status: 404 });
    assert.equal(missing.message, specOperation.responses[404].content["application/json"].example.message);
  }
  const empty = await request("GET", path(other), options);
  assert.deepEqual(empty, { status: "success", message: "comments fetched successfully", comments: [], length: 0, nextCursor: null });
  const ids = (rows) => rows.comments.map(({ _id }) => _id);
  const suffixes = (...ends) => ends.map((end) => id(end).toString());
  const defaultPage = await request("GET", listed, options);
  assert.deepEqual(ids(defaultPage), suffixes("009", "005", "004", "003"));
  assert.equal(defaultPage.nextCursor, null);
  const response = await fetch(base + listed + "?limit=2", {
    headers: { authorization: `Bearer ${owner.token}` }, signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const first = await response.json();
  assert.deepEqual(Object.keys(first).sort(), specOperation.responses[200].content["application/json"].schema.required.slice().sort());
  assert.equal(first.length, 2);
  assert.deepEqual(ids(first), suffixes("009", "005"));
  assert.equal(first.comments[0].editedAt, null);
  assert.equal(first.comments[1].editedAt, "2020-01-02T00:10:00.000Z");
  assert.deepEqual(Object.keys(first.comments[0]).sort(), ["_id", "createdAt", "editedAt", "publisher", "text"]);
  assert.deepEqual(Object.keys(first.comments[0].publisher).sort(), ["_id", "firstName", "lastName", "username"]);
  assert.equal(first.comments[0].publisher._id, owner.user._id);
  assert.equal(first.nextCursor, `${tied.toISOString()}_${id("005")}`);
  const inserted = await request("POST", listed, { ...options, input: { text: "New comment between pages" }, status: 201 });
  const second = await request("GET", `${listed}?limit=2&cursor=${encodeURIComponent(first.nextCursor)}`, options);
  assert.deepEqual(ids(second), suffixes("004", "003"));
  assert.equal(second.length, 2);
  assert.equal(second.nextCursor, null);
  assert.equal((await request("GET", `${listed}?limit=1`, options)).comments[0]._id, inserted.comment._id);
  await Comment.insertMany(Array.from({ length: 11 }, (_, i) => ({
    post: other.id, publisher: owner.user._id, text: `Pagination fixture ${i}`,
  })));
  const defaultLimit = await request("GET", path(other), options);
  assert.equal(defaultLimit.length, 10);
  assert.ok(defaultLimit.nextCursor);
  const maximumLimit = await request("GET", `${path(other)}?limit=100`, options);
  assert.equal(maximumLimit.length, 11);
  assert.equal(maximumLimit.nextCursor, null);
  assert.equal(await Comment.countDocuments({ post: post.id }), 8); // Visibility did not delete records.
};
