const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const Post = require("../src/models/postModel");
const User = require("../src/models/userModel");
const { findVisiblePostPage } = require("../src/utils/postVisibility");

function cursorPlan(explain) {
  return explain.stages.find((stage) => stage.$cursor).$cursor.queryPlanner.winningPlan;
}
function stages(plan) {
  return new Set(JSON.stringify(plan).match(/"stage":"[A-Z_]+"/g)?.map((item) => item.slice(9, -1)));
}
const postIds = (posts) => posts.map(({ _id }) => _id.toString());

module.exports = async function feedQueryPlans({ request }) {
  const authors = Array.from({ length: 240 }, (_, i) => ({
    _id: new Types.ObjectId(), username: `feed_plan_fixture_${i}`, email: `feed_plan_fixture_${i}@example.invalid`,
    firstName: "Local", lastName: "Fixture", deletedAt: i % 13 === 0 ? new Date() : null,
  }));
  await User.collection.insertMany(authors);
  const epoch = Date.UTC(2050, 0, 1);
  await Post.collection.insertMany(Array.from({ length: 6000 }, (_, i) => ({
    publisher: authors[i % authors.length]._id, text: `Local feed fixture ${i}`,
    createdAt: new Date(epoch + ((i * 127) % 3000) * 3000),
    ...(i % 7 === 0 ? { deletedAt: new Date() } : i % 17 ? { deletedAt: null } : {}),
  })));
  await Post.init();
  const declared = await Post.listIndexes();
  assert.deepEqual(declared.find(({ name }) => name === "visible_post_chronology")?.partialFilterExpression, { deletedAt: null });

  const recent = { createdAt: -1, _id: -1 };
  const small = authors.slice(1, 9).map(({ _id }) => _id);
  const broad = authors.slice(1, 222).map(({ _id }) => _id);
  const query = (options, page = 1) => findVisiblePostPage({ ...options, page, limit: 10 });
  const scan = (options, page) => query(options, page).hint({ $natural: 1 });
  const oldChronology = cursorPlan(await scan({ sort: recent }, 1).explain("executionStats"));
  const newChronology = cursorPlan(await query({ sort: recent }).explain("executionStats"));
  const shuffledSelection = cursorPlan(await query({}).explain("executionStats"));
  assert.ok(stages(oldChronology).has("SORT"));
  assert.ok(!stages(newChronology).has("SORT"));
  assert.ok(JSON.stringify(newChronology).includes("visible_post_chronology"));
  assert.ok(stages(shuffledSelection).has("COLLSCAN"));
  for (const options of [{}, { sort: recent }, { sort: recent, publisherIds: small }, { sort: recent, publisherIds: broad },
    { sort: { createdAt: 1, _id: 1 }, publisherIds: broad }]) {
    for (const page of [1, 2, 11]) {
      const before = await scan(options, page);
      const after = await query(options, page);
      assert.deepEqual(postIds(after), postIds(before));
      assert.ok(after.every(({ publisher, deletedAt }) => publisher && deletedAt == null));
    }
  }
  const expected = postIds(await scan({}, 2)).sort();
  const defaultPage = await request("GET", "/api/v1/posts?page=2");
  assert.deepEqual(postIds(defaultPage.posts).sort(), expected);
  const explicitShuffle = await request("GET", "/api/v1/posts?page=2&newestFirst=false");
  assert.deepEqual(postIds(explicitShuffle.posts).sort(), expected);
};
