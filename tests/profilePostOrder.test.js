const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const app = require("../src/app");
const Post = require("../src/models/postModel");
const User = require("../src/models/userModel");

const objectId = (suffix) => new Types.ObjectId(`66a1f0d8a2c6d5d8f1e9a${suffix}`);

test("profile pages visible posts and uses descending ID to order tied times", async (t) => {
  const publisher = objectId("111");
  const tied = new Date("2026-08-02T00:00:00.000Z");
  const earlier = new Date("2026-08-01T00:00:00.000Z");
  const docs = [
    { _id: objectId("002"), createdAt: tied },
    { _id: objectId("001"), createdAt: tied },
    { _id: objectId("004"), createdAt: earlier },
    { _id: objectId("003"), createdAt: tied },
  ].map((row) => ({ ...row, publisher, text: "Fixture post", deletedAt: null }));

  t.mock.method(User.collection, "findOne", async (filter) => {
    assert.equal(String(filter._id), String(publisher));
    return { _id: publisher, username: "reader", firstName: "Test", lastName: "Reader" };
  });
  t.mock.method(Post.collection, "find", (filter, options) => {
    assert.equal(String(filter.publisher), String(publisher));
    assert.deepEqual(filter.deletedAt, { $eq: null });
    assert.deepEqual(options.sort, { createdAt: -1, _id: -1 });
    assert.equal(options.readPreference.mode, "primary");
    return { toArray: async () => [...docs].sort((left, right) =>
      right.createdAt - left.createdAt || String(right._id).localeCompare(String(left._id)),
    ).slice(options.skip, options.skip + options.limit) };
  });
  t.mock.method(Post.collection, "countDocuments", async (filter) => {
    assert.deepEqual(filter, { publisher, deletedAt: { $eq: null } });
    return docs.length;
  });

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/users/${publisher}?page=2&limit=2`);
  const body = await response.json();
  assert.equal(response.status, 200, body.message);
  assert.deepEqual(Object.keys(body).sort(), ["message", "numOfPosts", "posts", "status", "user"]);
  assert.equal(body.numOfPosts, docs.length);
  assert.deepEqual(body.posts.map((post) => post._id), ["001", "004"].map((id) => String(objectId(id))));
});
