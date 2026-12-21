const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const User = require("../src/models/userModel");

module.exports = async function ownershipMedia({ base, request, spec, owner }) {
  const signup = "/api/v1/users/signup";
  const login = "/api/v1/users/login";
  const posts = "/api/v1/posts";
  const profile = "/api/v1/users/me";
  const adminDelete = `${posts}/delete-user-post`;
  const sample = (username) => ({
    username, email: `${username}@example.invalid`, firstName: "Fixture", lastName: "Reader", password: "LocalFixture8!",
  });
  const regular = sample("other_reader");
  const moderator = sample("fixture_moderator");
  const other = await request("POST", signup, { input: regular });
  // Give only this disposable fixture its role, without adding a production bootstrap path.
  await User.create({ ...moderator, role: "ADMIN" });
  const admin = await request("POST", login, { input: { email: moderator.email, password: moderator.password } });
  assert.equal(admin.user.role, "ADMIN");
  assert.equal(owner.user.role, "USER");

  const image = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#576d92" } }).png().toBuffer();
  function multipart(field, fields = {}) {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    form.append(field, new Blob([image], { type: "image/png" }), "fixture.png");
    return form;
  }
  function responseExample(route, method, status, name) {
    const content = spec.paths[route][method].responses[status].content["application/json"];
    return name ? content.examples[name].value : content.example;
  }
  function responseBody(result) {
    const { stack, ...body } = result;
    if (result.status === "fail") assert.equal(typeof stack, process.env.NODE_ENV === "production" ? "undefined" : "string");
    return body;
  }
  const created = await request("POST", posts, { token: owner.token, form: multipart("photos", { text: "Fixture with image" }), status: 201 });
  assert.equal(created.message, responseExample(posts, "post", 201, "withPhoto").message);
  const postId = created.post._id;
  const file = created.post.photos[0];
  const assetURL = `${base}/uploads/${encodeURIComponent(path.basename(file))}`;
  const stored = await fs.readFile(file);
  const imageReply = await fetch(assetURL, { signal: AbortSignal.timeout(5000) });
  assert.equal(imageReply.status, 200);
  assert.equal(imageReply.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await imageReply.arrayBuffer()), stored);

  const edited = await request("PATCH", `${posts}/${postId}`, { token: owner.token, input: { text: "Fixture edited by its owner" } });
  assert.equal(edited.post.text, "Fixture edited by its owner");
  assert.equal(edited.message, responseExample(`${posts}/{id}`, "patch", 200).message);
  const rejected = await request("PATCH", `${posts}/${postId}`, { token: other.token, input: { text: "Ordinary edit by another reader" }, status: 404 });
  assert.deepEqual(responseBody(rejected), responseExample(`${posts}/{id}`, "patch", 404));
  const denied = await request("DELETE", `${adminDelete}/${postId}`, { token: other.token, status: 403 });
  assert.deepEqual(responseBody(denied), { status: "fail", message: "not allowed to complete this function" });
  const deleted = await request("DELETE", `${adminDelete}/${postId}`, { token: admin.token });
  assert.equal(deleted.message, responseExample(`${adminDelete}/{postId}`, "delete", 200).message);
  assert.equal(deleted.post.text, edited.post.text);
  assert.ok(deleted.post.deletedAt);
  const hidden = await fetch(assetURL, { signal: AbortSignal.timeout(5000) });
  assert.equal(hidden.status, 404);
  assert.deepEqual(responseBody(await hidden.json()), responseExample("/uploads/{filename}", "get", 404));
  const head = await fetch(assetURL, { method: "HEAD", signal: AbortSignal.timeout(5000) });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), "");
  assert.deepEqual(await fs.readFile(file), stored);
  assert.ok(!(await request("GET", `${posts}?newestFirst=true`)).posts.some((post) => post._id === postId));

  const originalAvatar = await request("PATCH", profile, { token: owner.token, form: multipart("profilePhoto") });
  const previousPhoto = originalAvatar.user.profilePhoto;
  const previousBytes = await fs.readFile(previousPhoto);
  const before = (await fs.readdir("uploads")).sort();
  const conflict = await request("PATCH", profile, {
    token: owner.token, form: multipart("profilePhoto", { username: regular.username }), status: 400,
  });
  const shown = responseExample(profile, "patch", 400, "duplicateField");
  assert.deepEqual(responseBody(conflict), { ...shown, message: shown.message.replace("taken_fixture", regular.username) });
  assert.deepEqual((await fs.readdir("uploads")).sort(), before);
  assert.deepEqual(await fs.readFile(previousPhoto), previousBytes);
  const saved = await User.findById(owner.user._id).select("profilePhoto");
  assert.equal(saved.profilePhoto, previousPhoto);
  const replacement = await request("PATCH", profile, { token: owner.token, form: multipart("profilePhoto") });
  assert.equal(replacement.message, responseExample(profile, "patch", 200).message);
  assert.notEqual(replacement.user.profilePhoto, previousPhoto);
  assert.ok((await fs.stat(replacement.user.profilePhoto)).isFile());
  await assert.rejects(fs.stat(previousPhoto), { code: "ENOENT" });
  assert.deepEqual(await fs.readdir(".upload-staging"), []);
};
