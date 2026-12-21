const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const sharp = require("sharp");
const { Types } = require("mongoose");
const Post = require("../src/models/postModel");

module.exports = async function postTextLength({ request, spec, owner }) {
  const posts = "/api/v1/posts";
  const profile = `/api/v1/users/${owner.user._id}`;
  const auth = { token: owner.token };
  const createDocs = spec.paths[posts].post;
  const editDocs = spec.paths[`${posts}/{id}`].patch;
  assert.equal(createDocs.requestBody.content["multipart/form-data"].schema.properties.text.maxLength, 5000);
  assert.equal(editDocs.requestBody.content["application/json"].schema.properties.text.maxLength, 5000);
  const shown = (operation) => operation.responses[400].content["application/json"].examples.textTooLong.value.message;
  const photosBefore = (await fs.readdir("uploads")).sort();
  const postsBefore = await Post.countDocuments();
  const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#496888" } }).png().toBuffer();
  const form = (text) => {
    const fields = new FormData();
    fields.append("text", text);
    fields.append("photos", new Blob([image], { type: "image/png" }), "fixture.png");
    return fields;
  };
  const rejected = await request("POST", posts, { ...auth, form: form("ح".repeat(5001)), status: 400 });
  assert.equal(rejected.message, shown(createDocs));
  assert.deepEqual((await fs.readdir("uploads")).sort(), photosBefore);
  assert.equal(await Post.countDocuments(), postsBefore);
  assert.deepEqual(await fs.readdir(".upload-staging"), []);

  const atLimit = "😀".repeat(2500);
  const created = await request("POST", posts, { ...auth, form: form(` ${atLimit}\t`), status: 201 });
  assert.equal(created.post.text, atLimit);
  assert.equal(created.post.photos.length, 1);
  assert.ok((await fs.stat(created.post.photos[0])).isFile());
  const path = `${posts}/${created.post._id}`;
  const denied = await request("PATCH", path, { ...auth, input: { text: `${atLimit}😀` }, status: 400 });
  assert.equal(denied.message, shown(editDocs));
  assert.equal((await Post.findById(created.post._id)).text, atLimit);
  await assert.rejects(Post.findByIdAndUpdate(created.post._id, { text: `${atLimit}😀` }, {
    runValidators: true,
  }), (error) => error.errors?.text?.message === shown(editDocs));
  const replaced = await request("PATCH", path, { ...auth, input: { text: ` ${"ب".repeat(5000)} ` } });
  assert.equal(replaced.post.text, "ب".repeat(5000));
  const oldRows = await Post.collection.insertMany([1, 2].map(() => ({
    publisher: new Types.ObjectId(owner.user._id), text: "x".repeat(5001), createdAt: new Date(), editedAt: null, deletedAt: null,
  })));
  const list = await request("GET", `${profile}?limit=100`);
  assert.equal(list.posts.find(({ _id }) => _id === String(oldRows.insertedIds[0])).text.length, 5001);
  const legacy = `${posts}/${oldRows.insertedIds[0]}`;
  await request("PATCH", legacy, { ...auth, input: { text: "x".repeat(5001) }, status: 400 });
  assert.equal((await Post.findById(oldRows.insertedIds[0])).text.length, 5001);
  assert.equal((await request("PATCH", legacy, { ...auth, input: { text: "Shorter revised text" } })).post.text, "Shorter revised text");
  const removed = await request("DELETE", `${posts}/${oldRows.insertedIds[1]}`, auth);
  assert.equal(removed.post.text.length, 5001);
  assert.ok(removed.post.deletedAt);
};
