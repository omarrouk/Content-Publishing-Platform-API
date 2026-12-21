const assert = require("node:assert/strict");
const test = require("node:test");
const { Types } = require("mongoose");
const app = require("../src/app");
const Post = require("../src/models/postModel");
const Like = require("../src/models/likeModel");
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
  const aggregate = t.mock.method(Post.collection, "aggregate", (pipeline, { readPreference }) => {
    assert.equal(readPreference.mode ?? readPreference, "primary");
    const [live, order, author, requiredAuthor, skip, limit, counts, countField, removeSummary] = pipeline;
    assert.deepEqual(live, { $match: { deletedAt: null } });
    assert.deepEqual(order, { $sort: { createdAt: -1, _id: -1 } });
    assert.deepEqual(author.$lookup, {
      from: User.collection.name, localField: "publisher", foreignField: "_id", as: "publisher",
      pipeline: [{ $match: { deletedAt: null } }, { $project: { _id: 1, username: 1, firstName: 1, lastName: 1 } }],
    });
    assert.deepEqual(requiredAuthor, { $unwind: "$publisher" });
    assert.equal(counts.$lookup.from, Like.collection.name);
    assert.deepEqual(countField.$set.likeCount, { $ifNull: [{ $first: "$likeSummary.count" }, 0] });
    assert.deepEqual(removeSummary, { $unset: "likeSummary" });
    const page = [...posts].sort((left, right) =>
      right.createdAt - left.createdAt || String(right._id).localeCompare(String(left._id)),
    ).slice(skip.$skip, skip.$skip + limit.$limit);
    return { toArray: async () => page };
  });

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
    const body = await response.json();
    assert.equal(response.status, 200, body.message);
    assert.equal(body.length, suffixes.length);
    assert.deepEqual(body.posts.map((post) => post._id), suffixes.map((suffix) => String(objectId(suffix))));
  }

  await readPage(1, ["003", "002"]);
  await readPage(2, ["001", "004"]);
  await readPage(1, ["003", "002"]);
  assert.deepEqual(aggregate.mock.calls.map(({ arguments: [pipeline] }) => [pipeline[4].$skip, pipeline[5].$limit]), [[0, 2], [2, 2], [0, 2]]);
});
