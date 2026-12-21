const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const Like = require("../src/models/likeModel");

module.exports = async function likeState({ request, spec, owner, post }) {
  const posts = "/api/v1/posts";
  const target = `${posts}/${post._id}/like`;
  const retired = `${posts}/${post._id}/toggle-like`;
  const contract = spec.paths[`${posts}/{id}/like`];
  assert.deepEqual(Object.keys(contract).sort(), ["delete", "get", "put"]);
  assert.equal(spec.paths[`${posts}/{id}/toggle-like`], undefined);
  const stored = (user) => Like.findOne({ post: post._id, user });
  const count = () => Like.countDocuments({ post: post._id });
  const example = (method, status) => contract[method].responses[status].content["application/json"];
  const body = ({ stack, ...reply }) => {
    if (reply.status === "fail") assert.equal(typeof stack, process.env.NODE_ENV === "production" ? "undefined" : "string");
    return reply;
  };
  const auth = { token: owner.token };
  const add = () => request("PUT", target, auth);
  const drop = () => request("DELETE", target, auth);

  const matches = await Promise.all([add(), add(), add()]);
  assert.ok(matches[0].like._id);
  for (const match of matches) {
    const shown = example("put", 200).example;
    assert.deepEqual(match, {
      ...shown, like: { _id: matches[0].like._id, user: owner.user._id, post: post._id, __v: 0 },
    });
  }
  assert.deepEqual(await add(), matches[0]);
  assert.equal(await count(), 1);
  assert.equal(String((await stored(owner.user._id))._id), matches[0].like._id);
  assert.ok((await Like.collection.indexes()).some((index) => index.name === "unique_post_user_like" && index.unique));

  const other = await request("POST", "/api/v1/users/signup", { input: {
    username: "like_fixture_reader", email: "like-fixture@example.invalid",
    firstName: "Fixture", lastName: "Reader", password: "LocalFixture8!",
  } });
  await request("PUT", target, { token: other.token });
  assert.equal(await count(), 2);
  for (const reply of await Promise.all([drop(), drop(), drop()])) assert.deepEqual(reply, example("delete", 200).example);
  assert.deepEqual(await drop(), example("delete", 200).example);
  assert.equal(await stored(owner.user._id), null);
  assert.ok(await stored(other.user._id));
  assert.equal(await count(), 1);
  await request("DELETE", target, { token: other.token });
  assert.equal(await count(), 0);

  const absent = `${posts}/${new Types.ObjectId()}/like`;
  const invalid = `${posts}/${"g".repeat(24)}/like`;
  for (const method of ["PUT", "DELETE"]) {
    const op = method.toLowerCase();
    assert.deepEqual(body(await request(method, target, { status: 401 })), example(op, 401).examples.missingToken.value);
    assert.deepEqual(body(await request(method, invalid, { ...auth, status: 400 })), example(op, 400).examples.requestValidation.value);
    assert.deepEqual(body(await request(method, absent, { ...auth, status: 404 })), example(op, 404).example);
  }
  assert.deepEqual(body(await request("POST", retired, { ...auth, status: 404 })), { status: "fail", message: "Route Not Found" });
  assert.equal(await count(), 0);
  await request("DELETE", `${posts}/${post._id}`, auth);
  for (const method of ["PUT", "DELETE"]) {
    assert.deepEqual(body(await request(method, target, { ...auth, status: 404 })), example(method.toLowerCase(), 404).example);
  }
  assert.equal(await count(), 0);
};
