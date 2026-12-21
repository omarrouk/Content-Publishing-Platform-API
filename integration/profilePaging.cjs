const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const Post = require("../src/models/postModel");
const User = require("../src/models/userModel");

module.exports = async function profilePaging({ request, spec, owner }) {
  const accounts = "/api/v1/users";
  const fixture = (username, extras = {}) => ({ username, email: `${username}@example.invalid`,
    firstName: "Fixture", lastName: "Profile", password: "LocalFixture8!", ...extras });
  const profile = await User.create(fixture("paged_profile"));
  const empty = await User.create(fixture("empty_paged_profile"));
  const retired = await User.create(fixture("retired_paged_profile", { deletedAt: new Date() }));
  const at = new Date("2025-02-01T10:00:00Z");
  const postId = (n) => new Types.ObjectId(`66a1f0d8a2c6d5d8f1e9a${n.toString(16).padStart(3, "0")}`);
  const post = (n, extras = {}) => ({
    _id: postId(n), publisher: profile._id, createdAt: at, text: `Paged fixture ${n}`, ...extras,
  });
  await Post.create([
    ...Array.from({ length: 12 }, (_, i) => post(i + 1)),
    post(98, { publisher: owner.user._id }),
    post(97, { deletedAt: new Date() }),
    post(96, { publisher: retired._id }),
  ]);

  const url = `${accounts}/${profile.id}`;
  const first = await request("GET", url);
  const example = spec.paths[`${accounts}/{id}`].get.responses[200].content["application/json"].example;
  assert.equal(first.message, example.message);
  assert.deepEqual(Object.keys(first).sort(), Object.keys(example).sort());
  assert.deepEqual(Object.keys(first.user).sort(), Object.keys(example.user).sort());
  assert.deepEqual(Object.keys(first.posts[0]).sort(), Object.keys(example.posts[0]).sort());
  assert.equal(first.user._id, profile.id);
  assert.equal(first.numOfPosts, 12);
  assert.equal(first.posts.length, 10);
  const expected = Array.from({ length: 12 }, (_, i) => postId(12 - i).toString());
  assert.deepEqual(first.posts.map(({ _id }) => _id), expected.slice(0, 10));
  assert.ok(first.posts.every(({ publisher }) => publisher === profile.id));

  const second = await request("GET", `${url}?page=2`);
  assert.equal(second.numOfPosts, 12);
  assert.deepEqual(second.posts.map(({ _id }) => _id), expected.slice(10));
  assert.equal((await request("GET", `${url}?limit=100`)).posts.length, 12);
  const past = await request("GET", `${url}?page=99&limit=3`);
  assert.equal(past.numOfPosts, 12);
  assert.deepEqual(past.posts, []);
  const noPosts = await request("GET", `${accounts}/${empty.id}`);
  assert.equal(noPosts.numOfPosts, 0);
  assert.deepEqual(noPosts.posts, []);
  await request("GET", `${accounts}/${retired.id}`, { status: 404 });
  await request("GET", `${accounts}/${new Types.ObjectId()}`, { status: 404 });
  await request("GET", `${accounts}/not-a-user`, { status: 400 });
  for (const [query, key] of [["?page=0", "invalidPage"], ["?limit=101", "invalidLimit"],
    ["?page=9007199254740991&limit=100", "offsetTooLarge"]]) {
    const bad = await request("GET", url + query, { status: 400 });
    const documented = spec.paths[`${accounts}/{id}`].get.responses[400].content["application/json"].examples[key];
    assert.equal(bad.message, documented.value.message);
  }
  await request("GET", `${url}?page=1.5`, { status: 400 });

  const filter = { publisher: profile.id, deletedAt: { $eq: null } };
  const plan = await Post.find(filter).sort({ createdAt: -1, _id: -1 }).skip(2).limit(3).read("primary").explain("executionStats");
  const winner = JSON.stringify(plan.queryPlanner.winningPlan);
  assert.ok(winner.includes("profile_visible_post_order"), winner);
  assert.ok(!winner.includes('"stage":"SORT"'), winner);
  assert.equal(plan.executionStats.nReturned, 3);

  // These are existing posts from before the text cap, seeded without new-write
  // validators. Their page exceeds MongoDB's single BSON document limit.
  const largeText = "a".repeat(950 * 1024);
  await Post.collection.insertMany(Array.from({ length: 18 }, () => ({
    publisher: empty._id, text: largeText, createdAt: at, deletedAt: null,
  })));
  const large = await request("GET", `${accounts}/${empty.id}?limit=100`);
  assert.equal(large.numOfPosts, 18);
  assert.equal(large.posts.length, 18);
  assert.ok(large.posts.every(({ text }) => text.length === largeText.length));
};
