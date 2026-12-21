const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const Post = require("../src/models/postModel");
const User = require("../src/models/userModel");
const Like = require("../src/models/likeModel");
const { findVisiblePostPage } = require("../src/utils/postVisibility");

module.exports = async function likeReadViews({ base, request, spec, owner }) {
  const posts = "/api/v1/posts";
  const following = `${posts}/followings-posts`;
  const account = (username) => ({ username, email: `${username}@example.invalid`,
    firstName: "Fixture", lastName: "Reader", password: "LocalFixture8!" });
  const other = await request("POST", "/api/v1/users/signup", { input: account("like_view_reader") });
  const retired = await User.create({ ...account("retired_like_reader"), deletedAt: new Date() });
  const [target, zero, hidden] = await Post.create([
    { publisher: other.user._id, text: "Visible like total fixture", createdAt: new Date("2090-01-03") },
    { publisher: other.user._id, text: "Visible zero-like fixture", createdAt: new Date("2090-01-01") },
    { publisher: retired.id, text: "Hidden like fixture", createdAt: new Date("2090-01-04") },
  ]);
  await request("POST", `/api/v1/users/${other.user._id}/follow`, { token: owner.token, status: 201 });
  const state = `${posts}/${target.id}/like`;
  const zeroState = `${posts}/${zero.id}/like`;
  const visiblePage = "?newestFirst=true&limit=2";
  const pair = (result) => result.posts.map(({ _id, likeCount }) => [_id, likeCount]);
  const ownerOptions = { token: owner.token };
  const otherOptions = { token: other.token };
  await request("GET", state, { status: 401 });
  await request("GET", following, { status: 401 });
  assert.deepEqual(pair(await request("GET", `${posts}${visiblePage}`)), [[target.id, 0], [zero.id, 0]]);
  assert.equal((await request("GET", state, ownerOptions)).liked, false);
  assert.equal((await request("GET", zeroState, otherOptions)).liked, false);

  const removedActor = { post: target._id, user: retired._id };
  const missingActor = { post: target._id, user: new Types.ObjectId() };
  await Like.create([removedActor, missingActor, { post: hidden._id, user: other.user._id }]);
  await request("PUT", state, ownerOptions);
  assert.equal((await request("GET", state, ownerOptions)).liked, true);
  assert.equal((await request("GET", state, otherOptions)).liked, false);
  assert.deepEqual(pair(await request("GET", `${posts}${visiblePage}`)), [[target.id, 1], [zero.id, 0]]);
  await request("PUT", state, otherOptions);

  const guest = await request("GET", `${posts}${visiblePage}`);
  assert.deepEqual(pair(guest), [[target.id, 2], [zero.id, 0]]);
  assert.deepEqual(guest, await request("GET", `${posts}${visiblePage}`, ownerOptions));
  assert.deepEqual(pair(await request("GET", `${following}${visiblePage}`, ownerOptions)), [[target.id, 2], [zero.id, 0]]);
  const published = guest.posts[0];
  assert.equal(Object.hasOwn(published, "liked"), false);
  assert.equal(Object.hasOwn(published, "ownLike"), false);
  assert.equal(Object.hasOwn(published, "likeSummary"), false);
  assert.equal(Object.hasOwn(published, "likes"), false);
  assert.equal(Object.hasOwn(published, "likeUsers"), false);
  const explicitShuffle = await request("GET", `${posts}?newestFirst=false&limit=2`);
  const shuffled = await request("GET", `${posts}?limit=2`);
  assert.deepEqual(shuffled.posts.map(({ _id }) => _id).sort(), explicitShuffle.posts.map(({ _id }) => _id).sort());

  const operation = spec.paths[`${posts}/{id}/like`].get;
  const personal = await fetch(base + state, { headers: { authorization: `Bearer ${owner.token}` }, signal: AbortSignal.timeout(5000) });
  assert.equal(personal.status, 200);
  assert.equal(personal.headers.get("cache-control"), "private, no-store");
  const body = await personal.json();
  assert.deepEqual(Object.keys(body).sort(), operation.responses[200].content["application/json"].schema.required.slice().sort());
  assert.deepEqual(body, { status: "success", message: "like status fetched successfully", liked: true });
  await request("GET", `${posts}/invalid/like`, { ...ownerOptions, status: 400 });
  await request("GET", `${posts}/${hidden.id}/like`, { ...ownerOptions, status: 404 });
  await request("GET", `${posts}/${new Types.ObjectId()}/like`, { ...ownerOptions, status: 404 });

  const plan = await findVisiblePostPage({ sort: { createdAt: -1, _id: -1 }, limit: 2, page: 1 }).explain("executionStats");
  const countJoin = plan.stages?.find((stage) => stage.$lookup?.from === Like.collection.name);
  assert.ok(countJoin);
  assert.ok(countJoin.indexesUsed.includes("unique_post_user_like"), JSON.stringify(countJoin));
  assert.equal(Number(countJoin.nReturned), 2);

  await request("DELETE", state, ownerOptions);
  assert.equal((await request("GET", state, ownerOptions)).liked, false);
  assert.equal((await request("GET", state, otherOptions)).liked, true);
  assert.deepEqual(pair(await request("GET", `${posts}${visiblePage}`)), [[target.id, 1], [zero.id, 0]]);
  assert.ok(await Like.exists(removedActor));
  assert.ok(await Like.exists(missingActor));
};
