const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const path = require("node:path");
const { Types } = require("mongoose");
const User = require("../src/models/userModel");

const accounts = "/api/v1/users";
const roles = `${accounts}/update-user-role`;
const deletion = `${accounts}/delete-user-account`;
const sample = (username) => ({ username, email: `${username}@example.invalid`,
  firstName: "Fixture", lastName: "Admin", password: "LocalFixture8!" });

function runBootstrap(mongoUri, id) {
  const script = path.resolve(__dirname, "../scripts/bootstrap-admin.js");
  return new Promise((resolve) => execFile(process.execPath, [script, id], {
    env: { MONGODB_URI: mongoUri, NODE_ENV: process.env.NODE_ENV }, timeout: 8000,
  }, (error, stdout, stderr) => resolve({ code: error ? error.code : 0, stdout, stderr, killed: error?.killed })));
}

exports.verifyReplica = async ({ base, request, spec, mongoUri }) => {
  const signup = (username) => request("POST", `${accounts}/signup`, { input: sample(username) });
  const first = await signup("first_admin_option");
  const second = await signup("second_admin_option");
  const ordinary = await signup("non_admin_fixture");
  assert.equal(first.user.role, "USER");
  assert.equal(second.user.role, "USER");
  assert.equal(await User.countDocuments({ role: "ADMIN", deletedAt: null }), 0);
  const noTarget = await runBootstrap(mongoUri, new Types.ObjectId().toString());
  assert.equal(noTarget.code, 1);
  assert.match(noTarget.stderr, /no user found with this id/);

  const outcomes = await Promise.all([first, second].map(({ user }) => runBootstrap(mongoUri, user._id)));
  assert.deepEqual(outcomes.map(({ code }) => code).sort(), [0, 1]);
  assert.match(outcomes.find(({ code }) => code === 0).stdout, /First admin assigned/);
  assert.match(outcomes.find(({ code }) => code === 1).stderr, /An admin already exists/);
  assert.equal(await User.countDocuments({ role: "ADMIN", deletedAt: null }), 1);
  const winner = outcomes[0].code === 0 ? first : second;
  const other = outcomes[0].code === 0 ? second : first;
  const auth = ({ token }) => ({ token });
  const wantsUser = { input: { newRole: "USER" } };
  const wantsAdmin = { input: { newRole: "ADMIN" } };
  const roleExample = (status) => spec.paths[`${roles}/{id}`].patch.responses[status].content["application/json"].example;
  const delExample = (status) => spec.paths[`${deletion}/{id}`].delete.responses[status].content["application/json"].example;

  await request("PATCH", `${roles}/${other.user._id}`, { ...auth(ordinary), ...wantsAdmin, status: 403 });
  await request("PATCH", `${roles}/${new Types.ObjectId()}`, { ...auth(winner), ...wantsUser, status: 404 });
  await request("DELETE", `${deletion}/${new Types.ObjectId()}`, { ...auth(winner), status: 404 });
  const lastDemote = await request("PATCH", `${roles}/${winner.user._id}`, { ...auth(winner), ...wantsUser, status: 409 });
  const lastDelete = await request("DELETE", `${deletion}/${winner.user._id}`, { ...auth(winner), status: 409 });
  assert.equal(lastDemote.message, roleExample(409).message);
  assert.equal(lastDelete.message, delExample(409).message);
  assert.equal((await User.findById(winner.user._id)).role, "ADMIN");

  assert.equal((await request("PATCH", `${roles}/${other.user._id}`, { ...auth(winner), ...wantsAdmin })).user.role, "ADMIN");
  assert.equal(await User.countDocuments({ role: "ADMIN", deletedAt: null }), 2);
  const statuses = await Promise.all([
    fetch(`${base}${roles}/${winner.user._id}`, { method: "PATCH", signal: AbortSignal.timeout(7000),
      headers: { authorization: `Bearer ${winner.token}`, "content-type": "application/json" },
      body: JSON.stringify(wantsUser.input) }),
    fetch(`${base}${deletion}/${other.user._id}`, { method: "DELETE", signal: AbortSignal.timeout(7000),
      headers: { authorization: `Bearer ${other.token}` } }),
  ]);
  assert.deepEqual(statuses.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await statuses.find(({ status }) => status === 409).json()).message, roleExample(409).message);
  await statuses.find(({ status }) => status === 200).json();
  assert.equal(await User.countDocuments({ role: "ADMIN", deletedAt: null }), 1);
  const surviving = (await User.exists({ _id: winner.user._id, role: "ADMIN" })) ? winner : other;
  const result = await request("DELETE", `${deletion}/${ordinary.user._id}`, auth(surviving));
  assert.ok(result.user.deletedAt);
  assert.ok(await User.findById(ordinary.user._id).setOptions({ withDeleted: true }));
  assert.equal((await runBootstrap(mongoUri, ordinary.user._id)).code, 1);
};

exports.verifyStandalone = async ({ request, spec, mongoUri }) => {
  const admin = sample("standalone_admin_fixture");
  await User.create({ ...admin, role: "ADMIN" });
  const authenticated = await request("POST", `${accounts}/login`, { input: { email: admin.email, password: admin.password } });
  const target = await request("POST", `${accounts}/signup`, { input: sample("standalone_reader_fixture") });
  const id = target.user._id;
  const auth = { token: authenticated.token };
  const notPromoted = await request("PATCH", `${roles}/${id}`, { ...auth, input: { newRole: "ADMIN" }, status: 503 });
  const notDeleted = await request("DELETE", `${deletion}/${id}`, { ...auth, status: 503 });
  assert.equal(notPromoted.message, spec.paths[`${roles}/{id}`].patch.responses[503].content["application/json"].example.message);
  assert.equal(notDeleted.message, spec.paths[`${deletion}/{id}`].delete.responses[503].content["application/json"].example.message);
  assert.equal((await request("GET", `${accounts}/${id}`)).user.role, "USER");
  assert.equal((await User.findById(id)).deletedAt, null);
  const refused = await runBootstrap(mongoUri, id);
  assert.equal(refused.code, 1);
  assert.equal(refused.stderr.trim(), notPromoted.message);
  assert.equal((await User.db.db.listCollections({ name: "admin_invariants" }).toArray()).length, 0);
};
