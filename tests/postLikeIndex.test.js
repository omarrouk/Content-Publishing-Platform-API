const test = require("node:test");
const assert = require("node:assert/strict");
const Like = require("../src/models/likeModel");
const Post = require("../src/models/postModel");
const { setLike, removeLike } = require("../src/controllers/postController");

const postId = "66a1f0d8a2c6d5d8f1e9a444";
const userId = "66a1f0d8a2c6d5d8f1e9a111";

function applyLike(handler) {
  const reply = {};
  const req = { params: { id: postId }, user: { id: userId } };
  const res = {
    status(code) { reply.code = code; return this; },
    json(body) { reply.body = body; return this; },
  };
  return handler(req, res, (error) => { reply.error = error; }).then(() => reply);
}

test("like initialization builds the declared unique pair index just once", async (t) => {
  const indexes = Like.schema.indexes();
  assert.equal(indexes.length, 1);
  const [[keys, options]] = indexes;
  assert.deepEqual(keys, { post: 1, user: 1 });
  assert.equal(options.unique, true);
  assert.equal(options.name, "unique_post_user_like");
  const init = t.mock.method(Like, "init", async () => Like);
  const create = t.mock.method(Like, "createIndexes", async () => undefined);
  const first = Like.ensurePairIndex();
  const second = Like.ensurePairIndex();
  assert.equal(first, second);
  await first;
  assert.equal(Like.ensurePairIndex(), first);
  assert.equal(init.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 1);
});

test("setting a like waits for readiness then uses only the authenticated pair", async (t) => {
  t.mock.method(Post, "findOne", () => ({ select: () => ({ read: async () => ({ _id: postId }) }) }));
  let reached, complete;
  const gated = new Promise((resolve) => { reached = resolve; });
  const ready = new Promise((resolve) => { complete = resolve; });
  const init = t.mock.method(Like, "ensurePairIndex", () => { reached(); return ready; });
  const newLike = { _id: "66a1f0d8a2c6d5d8f1e9a555", user: userId, post: postId, __v: 0 };
  const write = t.mock.method(Like, "findOneAndUpdate", async (filter, update, options) => {
    assert.deepEqual(filter, { post: postId, user: userId });
    assert.deepEqual(update, { $setOnInsert: { __v: 0 } });
    assert.deepEqual(options, { upsert: true, returnDocument: "after" });
    return newLike;
  });
  const pending = applyLike(setLike);
  await gated;
  assert.equal(write.mock.callCount(), 0);
  complete();
  assert.deepEqual(await pending, {
    code: 200,
    body: { status: "success", message: "post liked successfully", like: newLike },
  });
  assert.equal(init.mock.callCount(), 1);
  assert.equal(write.mock.callCount(), 1);
});

test("removing a like uses the authenticated pair and succeeds without a prior row", async (t) => {
  t.mock.method(Post, "findOne", () => ({ select: () => ({ read: async (mode) => {
    assert.equal(mode, "primary");
    return { _id: postId };
  } }) }));
  const init = t.mock.method(Like, "ensurePairIndex", async () => {});
  const drop = t.mock.method(Like, "deleteOne", async (filter) => {
    assert.deepEqual(filter, { post: postId, user: userId });
    return { deletedCount: 0 };
  });
  assert.deepEqual(await applyLike(removeLike), {
    code: 200,
    body: { status: "success", message: "like removed successfully", like: null },
  });
  assert.equal(init.mock.callCount(), 1);
  assert.equal(drop.mock.callCount(), 1);
});

test("a failed index check stops both new writes and keeps the server error path", async (t) => {
  t.mock.method(Post, "findOne", () => ({ select: () => ({ read: async () => ({ _id: postId }) }) }));
  const setupError = new Error("Fixture index initialization failed");
  t.mock.method(Like, "ensurePairIndex", async () => { throw setupError; });
  const write = t.mock.method(Like, "findOneAndUpdate", async () => assert.fail("Cannot write"));
  const drop = t.mock.method(Like, "deleteOne", async () => assert.fail("Cannot delete"));
  for (const action of [setLike, removeLike]) {
    const reply = await applyLike(action);
    assert.equal(reply.code, undefined);
    assert.equal(reply.error.message, "Could not initialize the unique post-like index");
    assert.equal(reply.error.cause, setupError);
  }
  assert.equal(write.mock.callCount(), 0);
  assert.equal(drop.mock.callCount(), 0);
});
