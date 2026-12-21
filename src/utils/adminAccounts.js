const { Types } = require("mongoose");
const User = require("../models/userModel");
const AppError = require("./AppError");

const guardId = "active-admins";
const topologyMessage = "Account administration requires MongoDB with transaction support.";
const lastAdminMessage = "The last active admin cannot be deleted or demoted.";

async function withAdminGuard(action) {
  const db = User.db.db;
  if (!db) throw new AppError(topologyMessage, 503);
  const hello = await db.admin().command({ hello: 1 });
  if ((!hello.setName && hello.msg !== "isdbgrid") || hello.logicalSessionTimeoutMinutes == null) {
    throw new AppError(topologyMessage, 503);
  }

  const collection = db.collection("admin_invariants");
  const key = { _id: guardId };
  // Create the singleton before the transaction, not via a competing transaction upsert.
  try {
    await collection.updateOne(key, { $setOnInsert: { bootstrapped: false } }, {
      upsert: true, writeConcern: { w: "majority" },
    });
  } catch (error) {
    if (error.code !== 11000 || !await collection.findOne(key)) throw error;
  }

  return User.db.transaction(async (session) => {
    // Force a real write to the same document in every operation before reading admin state.
    // Concurrent conflicting transactions retry, then see the committed admin state.
    const guard = await collection.findOneAndUpdate(key, { $set: { version: new Types.ObjectId() } }, {
      session, returnDocument: "after",
    });
    if (!guard) throw new Error("Admin invariant record is missing");
    return action({ collection, guard, key, session });
  }, { readPreference: "primary", readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
}

async function bootstrapFirstAdmin(id) {
  return withAdminGuard(async ({ collection, guard, key, session }) => {
    if (guard.bootstrapped || await User.exists({ role: "ADMIN" }).session(session)) {
      throw new AppError("An admin already exists or bootstrap has already been completed.", 409);
    }
    const target = await User.findByIdAndUpdate(id, { role: "ADMIN" }, {
      session, runValidators: true, returnDocument: "after",
    }).select("_id");
    if (!target) throw new AppError("no user found with this id", 404);
    await collection.updateOne(key, { $set: { bootstrapped: true } }, { session });
    return target._id;
  });
}

async function changeAccount(actorId, targetId, { newRole, remove = false }) {
  return withAdminGuard(async ({ session }) => {
    if (!await User.exists({ _id: actorId, role: "ADMIN" }).session(session)) {
      throw new AppError("not allowed to complete this function", 403);
    }
    const target = await User.findById(targetId).select("role").session(session);
    if (!target) throw new AppError("no user found with this id", 404);
    if (target.role === "ADMIN" && (remove || newRole !== "ADMIN")) {
      if (!await User.exists({ role: "ADMIN", _id: { $ne: target._id } }).session(session)) {
        throw new AppError(lastAdminMessage, 409);
      }
    }
    const update = remove ? { deletedAt: new Date() } : { role: newRole };
    return User.findByIdAndUpdate(targetId, update, {
      session, runValidators: true, returnDocument: "after",
    });
  });
}

module.exports = { bootstrapFirstAdmin, changeAccount };
