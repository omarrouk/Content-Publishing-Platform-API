const test = require("node:test");
const assert = require("node:assert/strict");
const Post = require("../src/models/postModel");
const Comment = require("../src/models/commentModel");
const { editMyComment } = require("../src/controllers/postController");

const postId = "66a1f0d8a2c6d5d8f1e9a444";
const userId = "66a1f0d8a2c6d5d8f1e9a111";
const commentId = "66a1f0d8a2c6d5d8f1e9a555";
const text = "Updated fixture comment";

function edit() {
  const response = {};
  const req = { params: { postId, commentId }, user: { id: userId }, body: { text } };
  const res = {
    status(code) { response.code = code; return this; },
    json(body) { response.body = body; return this; },
  };
  return editMyComment(req, res, (error) => { response.error = error; }).then(() => response);
}

function postLookup(t, result) {
  return t.mock.method(Post, "findOne", (filter) => {
    assert.deepEqual(filter, { _id: postId });
    return { select(field) {
      assert.equal(field, "_id");
      return { async read(mode) { assert.equal(mode, "primary"); return result; } };
    } };
  });
}

test("comment edit uses the existing 404 and does not write when the parent is unavailable", async (t) => {
  const parent = postLookup(t, null);
  const write = t.mock.method(Comment, "findOneAndUpdate", async () => assert.fail("Do not write"));
  const { error } = await edit();
  assert.equal(error.statusCode, 404);
  assert.equal(error.message, "no comment found. check the entered data");
  assert.equal(parent.mock.callCount(), 1);
  assert.equal(write.mock.callCount(), 0);
});

test("editing an owned comment on an active parent preserves the existing reply", async (t) => {
  postLookup(t, { _id: postId });
  const comment = { _id: commentId, post: postId, publisher: userId, text };
  t.mock.method(Comment, "findOneAndUpdate", async (filter, update, options) => {
    assert.deepEqual(filter, { _id: commentId, post: postId, publisher: userId });
    assert.equal(update.text, text);
    assert.equal(options.returnDocument, "after");
    assert.equal(options.runValidators, true);
    return comment;
  });
  assert.deepEqual(await edit(), {
    code: 200,
    body: { status: "success", message: "comment edited successfully", comment },
  });
});


test("comment model applies the same inclusive text limits as the requests", () => {
  const validators = Comment.schema.path("text").validators;
  assert.ok(validators.some(({ type, minlength }) => type === "minlength" && minlength === 1));
  assert.ok(validators.some(({ type, maxlength }) => type === "maxlength" && maxlength === 1000));
  const model = (text) => new Comment({ post: postId, publisher: userId, text });
  for (const valid of [" x ", "x".repeat(1000)]) assert.ifError(model(valid).validateSync());
  assert.equal(model("   ").validateSync().errors.text.kind, "required");
  const error = model("x".repeat(1001)).validateSync().errors.text;
  assert.equal(error.kind, "maxlength");
  assert.equal(error.message, "Comment must not exceed 1000 characters");
});
