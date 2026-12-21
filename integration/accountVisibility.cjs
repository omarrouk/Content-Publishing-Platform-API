const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const User = require("../src/models/userModel");
const Post = require("../src/models/postModel");
const Comment = require("../src/models/commentModel");
const Like = require("../src/models/likeModel");
const Follow = require("../src/models/followModel");

module.exports = async function accountVisibility({ base, request, owner }) {
  const posts = "/api/v1/posts";
  const users = "/api/v1/users";
  const account = (username) => ({ username, email: `${username}@example.invalid`,
    firstName: "Fixture", lastName: "Account", password: "LocalFixture8!" });
  const retired = await request("POST", `${users}/signup`, { input: account("retiring_fixture") });
  const moderator = account("visibility_admin");
  await User.create({ ...moderator, role: "ADMIN" });
  const admin = await request("POST", `${users}/login`, { input: { email: moderator.email, password: moderator.password } });
  const visible = owner.user._id;
  const hidden = retired.user._id;
  const files = Object.fromEntries(["only-post", "only-profile", "shared-post", "shared-profile", "no-reference"].map((name) =>
    [name, `uploads/visibility-${name}.png`],
  ));
  const sample = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#576d92" } }).png().toBuffer();
  await fs.mkdir("uploads", { recursive: true });
  await Promise.all(Object.values(files).map((file) => fs.writeFile(file, sample)));
  await User.updateOne({ _id: hidden }, { profilePhoto: files["only-profile"] });
  await User.updateOne({ _id: visible }, { profilePhoto: files["shared-profile"] });
  const [older, retiredPost, newer] = await Post.create([
    { publisher: admin.user._id, text: "Visible older fixture", createdAt: new Date("2040-01-01") },
    { publisher: hidden, text: "Hidden account fixture", createdAt: new Date("2040-01-02"), photos: [files["only-post"], files["shared-post"], files["shared-profile"]] },
    { publisher: admin.user._id, text: "Visible newer fixture", createdAt: new Date("2040-01-03"), photos: [files["shared-post"]] },
  ]);
  const target = `${posts}/${retiredPost.id}`;
  const follow = async (id) => request("POST", `${users}/${id}/follow`, { token: owner.token, status: 201 });
  await follow(hidden);
  await follow(admin.user._id);
  const parentComment = await request("POST", `${target}/comments`, {
    token: owner.token, input: { text: "Retained discussion fixture" }, status: 201,
  });
  const retiredComment = await request("POST", `${posts}/${newer.id}/comments`, {
    token: retired.token, input: { text: "Retained author's fixture" }, status: 201,
  });
  await request("PUT", `${target}/like`, { token: owner.token });
  await request("PUT", `${posts}/${newer.id}/like`, { token: retired.token });
  const edit = `${target}/comments/${parentComment.comment._id}`;
  const sort = "?newestFirst=true&limit=2";
  const following = `${posts}/followings-posts`;
  const ids = ({ posts: rows }) => rows.map(({ _id }) => _id);
  assert.deepEqual(ids(await request("GET", `${posts}${sort}`)), [newer.id, retiredPost.id]);
  assert.deepEqual(ids(await request("GET", `${following}${sort}`, { token: owner.token })), [newer.id, retiredPost.id]);

  const asset = (name, init) => fetch(`${base}/uploads/${path.basename(files[name])}`, {
    signal: AbortSignal.timeout(5000), ...init,
  });
  const prior = {};
  for (const name of Object.keys(files)) {
    const response = await asset(name);
    assert.equal(response.status, 200, name);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), sample);
    prior[name] = response.headers.get("etag");
    assert.ok(prior[name]);
  }

  const deletion = await request("DELETE", `${users}/delete-user-account/${hidden}`, { token: admin.token });
  assert.ok(deletion.user.deletedAt);
  for (const [route, options] of [[posts, {}], [following, { token: owner.token }]]) {
    const feed = await request("GET", `${route}${sort}`, options);
    assert.deepEqual(ids(feed), [newer.id, older.id]);
    assert.ok(!ids(await request("GET", route, options)).includes(retiredPost.id));
    assert.deepEqual(Object.keys(feed.posts[0].publisher).sort(), ["_id", "firstName", "lastName", "username"]);
  }
  await request("GET", `${users}/${hidden}`, { status: 404 });
  await request("GET", following, { token: retired.token, status: 401 });
  for (const method of ["PUT", "DELETE"]) {
    const result = await request(method, `${target}/like`, { token: owner.token, status: 404 });
    assert.equal(result.message, "no post found with this id");
  }
  await request("POST", `${target}/comments`, { token: owner.token, input: { text: "New ordinary reply" }, status: 404 });
  await request("PATCH", edit, { token: owner.token, input: { text: "Ordinary edit" }, status: 404 });

  for (const name of ["only-post", "only-profile"]) {
    const gone = await asset(name, { headers: { "if-none-match": prior[name], "cache-control": "max-age=0" } });
    assert.equal(gone.status, 404);
    assert.equal(gone.headers.get("cache-control"), "no-store");
    assert.equal((await gone.json()).message, "Route Not Found");
    const head = await asset(name, { method: "HEAD" });
    assert.equal(head.status, 404);
    assert.equal(await head.text(), "");
  }
  for (const name of ["shared-post", "shared-profile", "no-reference"]) {
    const response = await asset(name, { headers: { "if-none-match": prior[name], "cache-control": "max-age=0" } });
    assert.equal(response.status, 304);
    assert.equal(await response.text(), "");
  }
  for (const file of Object.values(files)) assert.deepEqual(await fs.readFile(file), sample);
  assert.equal((await Post.findById(retiredPost.id)).publisher.toString(), hidden);
  assert.ok(await Comment.findById(parentComment.comment._id));
  assert.ok(await Comment.findById(retiredComment.comment._id));
  assert.ok(await Like.exists({ post: retiredPost.id, user: visible }));
  assert.ok(await Like.exists({ post: newer.id, user: hidden }));
  assert.ok(await Follow.exists({ follower: visible, following: hidden }));
};
