const bcrypt = require("bcryptjs");
const { createHash, randomBytes, timingSafeEqual } = require("crypto");
const { Types } = require("mongoose");
const User = require("../models/userModel");
const AppError = require("../utils/AppError");
const emailUtils = require("../utils/emailUtils");
const { getSessionGeneration, sessionGenerationCondition } = require("../utils/sessionState");

const changeLifetimeMs = 15 * 60 * 1000;
const validateUpdates = { runValidators: true, writeConcern: { w: "majority" } };
const fingerprint = (value) => createHash("sha256").update(value).digest("hex");
const matches = (expected, actual) => /^[a-f0-9]{64}$/.test(expected ?? "") && timingSafeEqual(
  Buffer.from(expected, "hex"), Buffer.from(actual, "hex"),
);
const logoutEpoch = (user) => user?.loggedOutAt?.getTime() ?? null;
const sameSessionState = (left, right) => logoutEpoch(left) === logoutEpoch(right) &&
  getSessionGeneration(left) === getSessionGeneration(right);
const invalidProof = () => new AppError("Email confirmation is invalid or has expired.", 400);
const safeFailure = () => new AppError("Something went wrong!", 500);
const reauthenticate = () => new AppError("Current password is incorrect or the session has changed.", 401);
const acknowledge = (res, statusCode, message) => res.status(statusCode).json({ status: "success", message });

const emailFor = (to, proof, current) => ({
  to,
  subject: current ? "Confirm change to your account email" : "Confirm your proposed account email",
  text: [
    current ? "A change was requested for the email on your Content Publishing Platform account."
      : "This email was proposed as a new address for a Content Publishing Platform account.",
    "No change is made until both addresses are confirmed.",
    "If you did not ask for this change, do not share this confirmation value or approve it.",
    "While signed in, enter this value in the JSON body of POST /api/v1/users/me/email-change/confirm on your usual API host.",
    `Confirmation value: ${proof}`,
    "The request expires after 15 minutes.",
  ].join("\n"),
});

exports.requestChange = async (req, res, next) => {
  try {
    const { currentPassword, newEmail } = req.body;
    const user = await User.findById(req.user.id).select("email loggedOutAt +password +sessionGeneration").read("primary");
    if (!user || !sameSessionState(user, req.user) ||
        !await bcrypt.compare(currentPassword, user.password)) throw reauthenticate();
    if (newEmail === user.email) throw new AppError("Use a different email address.", 400);

    const oldCode = randomBytes(32).toString("hex");
    const newCode = randomBytes(32).toString("hex");
    if (oldCode === newCode) throw safeFailure();
    const requestId = new Types.ObjectId();
    const expiresAt = new Date(Date.now() + changeLifetimeMs);
    const account = {
      _id: user._id, email: user.email, loggedOutAt: user.loggedOutAt ?? null, deletedAt: null,
      sessionGeneration: sessionGenerationCondition(user),
    };
    const started = await User.updateOne({ ...account, password: user.password }, {
      $set: { pendingEmailChange: {
        requestId, newEmail, expiresAt, ready: false, authorizedLogoutAt: user.loggedOutAt ?? null,
        authorizedSessionGeneration: getSessionGeneration(user),
        oldProof: fingerprint(oldCode), newProof: fingerprint(newCode),
      } },
    }, validateUpdates);
    if (started.matchedCount !== 1) throw reauthenticate();

    // An unfinished dispatch must never authorize a change. No automatic retry or resend.
    try {
      await emailUtils.sendEmail(emailFor(user.email, oldCode, true), { accountEmailChange: true });
      await emailUtils.sendEmail(emailFor(newEmail, newCode, false), { accountEmailChange: true });
    } catch {
      throw safeFailure();
    }
    const ready = await User.updateOne({
      ...account, "pendingEmailChange.requestId": requestId,
      "pendingEmailChange.ready": false, "pendingEmailChange.expiresAt": { $gt: new Date() },
    }, { $set: { "pendingEmailChange.ready": true } }, validateUpdates);
    if (ready.matchedCount !== 1) throw invalidProof();
    return acknowledge(res, 202, "Confirm the change at both email addresses.");
  } catch (error) {
    return next(error instanceof AppError ? error : safeFailure());
  }
};

exports.confirmChange = async (req, res, next) => {
  try {
    const submitted = fingerprint(req.body.confirmation);
    // A concurrent proof can change the pending record once. Re-read on confirmed no-match only.
    for (let attempt = 0; attempt < 3; attempt++) {
      const user = await User.findById(req.user.id).select("email loggedOutAt +pendingEmailChange +sessionGeneration").read("primary");
      const pending = user?.pendingEmailChange;
      if (!pending?.ready || pending.expiresAt <= new Date()) throw invalidProof();
      if (!sameSessionState(user, req.user) || getSessionGeneration(user) !== pending.authorizedSessionGeneration ||
          logoutEpoch(user) !== (pending.authorizedLogoutAt?.getTime() ?? null)) {
        throw invalidProof();
      }
      const side = matches(pending.oldProof, submitted) ? "oldProof"
        : matches(pending.newProof, submitted) ? "newProof" : null;
      if (!side) throw invalidProof();
      const other = side === "oldProof" ? "newProof" : "oldProof";
      const finalProof = pending[other] === null;
      const predicate = {
        _id: user._id, email: user.email, deletedAt: null, loggedOutAt: user.loggedOutAt ?? null,
        sessionGeneration: sessionGenerationCondition(user),
        "pendingEmailChange.requestId": pending.requestId,
        "pendingEmailChange.ready": true, "pendingEmailChange.expiresAt": { $gt: new Date() },
        [`pendingEmailChange.${side}`]: submitted, [`pendingEmailChange.${other}`]: pending[other],
      };
      const update = finalProof ? {
        $set: { email: pending.newEmail, resetPasswordToken: null, resetPasswordTokenExpiredAt: null },
        $unset: { pendingEmailChange: 1 },
      } : { $set: { [`pendingEmailChange.${side}`]: null } };
      const result = await User.updateOne(predicate, update, validateUpdates);
      if (result.matchedCount === 1) {
        return acknowledge(res, 200, finalProof ? "Email address changed." : "Email confirmed. Confirm the other address to finish.");
      }
    }
    throw invalidProof();
  } catch (error) {
    if (error?.code === 11000) return next(new AppError("Email address is unavailable.", 409));
    return next(error instanceof AppError ? error : safeFailure());
  }
};
