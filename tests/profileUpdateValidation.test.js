const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const mongoose = require("mongoose");
const sharp = require("sharp");
const User = require("../src/models/userModel");
const { updateMyProfile } = require("../src/controllers/userController");

const userId = "66a1f0d8a2c6d5d8f1e9a111";

async function updateProfile(body, file) {
  const reply = {};
  const req = { user: { id: userId }, body, file };
  const res = {
    status(code) { reply.code = code; return this; },
    json(result) { reply.body = result; return this; },
  };
  await updateMyProfile(req, res, (error) => { reply.error = error; });
  return reply;
}

test("a text-only profile write runs model validators and returns the same profile shape", async (t) => {
  const user = { _id: userId, firstName: "Updated" };
  t.mock.method(User, "findByIdAndUpdate", async (id, values, options) => {
    assert.equal(id, userId);
    assert.deepEqual(values, { firstName: "Updated" });
    assert.deepEqual(options, { returnDocument: "after", runValidators: true });
    return user;
  });
  assert.deepEqual(await updateProfile({ firstName: "Updated" }), {
    code: 200,
    body: { status: "success", message: "profile updated successfully", user },
  });
});

test("model rejection on a guarded avatar update discards the temporary upload, not the existing photo", async (t) => {
  const cwd = process.cwd();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "profile-validation-"));
  t.after(async () => { process.chdir(cwd); await fs.rm(dir, { recursive: true, force: true }); });
  process.chdir(dir);
  const oldPhoto = "uploads/1600000000000-42-previous.png";
  const buffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#46758f" } }).png().toBuffer();
  await fs.mkdir("uploads");
  await fs.writeFile(oldPhoto, buffer);
  t.mock.method(User, "findById", () => ({ select: () => ({ read: async (mode) => {
    assert.equal(mode, "primary");
    return { profilePhoto: oldPhoto };
  } }) }));
  const rejected = new mongoose.Error.ValidationError();
  rejected.addError("firstName", new mongoose.Error.ValidatorError({ message: "Fixture model rejection" }));
  const update = t.mock.method(User, "findOneAndUpdate", async (filter, values, options) => {
    assert.deepEqual(filter, { _id: userId, profilePhoto: oldPhoto });
    assert.equal(values.firstName, "Fixture");
    assert.deepEqual(options, { returnDocument: "after", writeConcern: { w: "majority" }, runValidators: true });
    assert.notEqual(values.profilePhoto, oldPhoto);
    assert.ok((await fs.stat(values.profilePhoto)).isFile());
    throw rejected;
  });
  assert.deepEqual(await updateProfile({ firstName: "Fixture" }, { originalname: "new.png", buffer }), { error: rejected });
  assert.equal(update.mock.callCount(), 1);
  assert.deepEqual(await fs.readdir("uploads"), [path.basename(oldPhoto)]);
  assert.deepEqual(await fs.readFile(oldPhoto), buffer);
  assert.deepEqual(await fs.readdir(".upload-staging"), []);
});
