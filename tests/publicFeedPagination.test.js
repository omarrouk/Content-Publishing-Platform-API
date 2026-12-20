const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const app = require("../src/app");
const Post = require("../src/models/postModel");
const User = require("../src/models/userModel");

const objectId = (suffix) => new Types.ObjectId(`66a1f0d8a2c6d5d8f1e9a${suffix}`);

test("the newest public feed orders tied posts consistently across pages", async (t) => {
  const publisher = objectId("111");
  const sameTime = new Date("2026-08-02T00:00:00.000Z");
  const earlier = new Date("2026-08-01T00:00:00.000Z");
  const posts = [
    { _id: objectId("002"), createdAt: sameTime },
    { _id: objectId("001"), createdAt: sameTime },
    { _id: objectId("004"), createdAt: earlier },
    { _id: objectId("003"), createdAt: sameTime },
  ].map((post) => ({ ...post, publisher, text: "Fixture post", deletedAt: null }));

  // Run the real HTTP/controller/Mongoose query path, but replace DB I/O so
  // the default test command doesn't need a MongoDB process.
  const find = t.mock.method(Post.collection, "find", (_filter, { sort, skip, limit }) => {
    assert.deepEqual(sort, { createdAt: -1, _id: -1 });
    const page = [...posts].sort((left, right) =>
      right.createdAt - left.createdAt || String(right._id).localeCompare(String(left._id)),
    ).slice(skip, skip + limit);
    return { toArray: async () => page };
  });
  t.mock.method(User.collection, "find", () => ({
    toArray: async () => [{ _id: publisher, username: "reader", firstName: "Test", lastName: "Reader" }],
  }));

  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((err) => err ? reject(err) : resolve());
  }));

  const url = `http://127.0.0.1:${server.address().port}/api/v1/posts`;
  async function readPage(page, suffixes) {
    const response = await fetch(`${url}?newestFirst=true&page=${page}&limit=2`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.length, suffixes.length);
    assert.deepEqual(body.posts.map((post) => post._id), suffixes.map((suffix) => String(objectId(suffix))));
  }

  await readPage(1, ["003", "002"]);
  await readPage(2, ["001", "004"]);
  await readPage(1, ["003", "002"]);
  assert.deepEqual(find.mock.calls.map(({ arguments: [, query] }) => [query.skip, query.limit]), [[0, 2], [2, 2], [0, 2]]);
});
