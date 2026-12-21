const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const { Error: MongooseError } = require("mongoose");
const User = require("../models/userModel");
const jwtUtils = require("../utils/jwtUtils");
const { sessionPayload, sessionInvalidationUpdate, invalidateDocumentSessions } = require("../utils/sessionState");
const emailUtils = require("../utils/emailUtils");
const AppError = require("../utils/AppError");
const { withUploadedImages } = require("../utils/imageUploads");

exports.signup = async (req, res, next) => {
  try {
    const { username, email, password, firstName, lastName } = req.body;

    if (!(username && email && password && firstName && lastName)) {
      throw new AppError("some missed info are required", 400);
    }

    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser?.email === email) {
      throw new AppError("this email is already used by another user", 400);
    }
    if (existingUser?.username === username) {
      throw new AppError("this username is already used by another user", 400);
    }

    const user = await withUploadedImages(req.file ? [req.file] : [], ([profilePhoto]) =>
      User.create({
        username,
        email,
        password,
        firstName,
        lastName,
        profilePhoto: profilePhoto ?? null,
      }),
    );

    const token = jwtUtils.signToken(sessionPayload(user));

    user.password = undefined;

    res.status(200).json({
      status: "success",
      message: "user created successfully",
      //TODO remove token
      token,
      user,
    });
  } catch (error) {
    next(error);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email) throw new AppError("email is required for login", 400);

    if (!password) throw new AppError("password is required for login", 400);

    const user = await User.findOne({ email }).select("+password +sessionGeneration").read("primary");

    if (!user) throw new AppError("wrong email or password", 401);

    const isRightPassword = await bcrypt.compare(
      req.body.password,
      user.password,
    );

    if (!isRightPassword) throw new AppError("wrong email or password", 401);

    const token = jwtUtils.signToken(sessionPayload(user));

    user.password = undefined;

    res.status(200).json({
      status: "success",
      message: "user logged in successfully",
      //TODO remove token
      token,
      user,
    });
  } catch (error) {
    next(error);
  }
};

exports.logout = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const user = await User.findByIdAndUpdate(
      userId,
      sessionInvalidationUpdate(),
      {
        returnDocument: "after",
      },
    );

    res.status(200).json({
      status: "success",
      message: "logged out successfully",
      //TODO remove user
      user,
    });
  } catch (error) {
    next(error);
  }
};

const resetLifetimeMinutes = 10;

exports.forgotMyPassword = async (req, res, next) => {
  const email = req.body?.email;
  if (!email) return next(new AppError("provide user email", 400));

  try {
    const user = await User.findOne({ email });
    if (user) {
      const resetToken = crypto.randomBytes(32).toString("hex");
      // An in-flight recovery for a previous email must not create new recovery state after cutover.
      user.$where = { email, deletedAt: null };
      const resetHashToken = crypto
        .createHash("sha256")
        .update(resetToken)
        .digest("hex");

      user.resetPasswordToken = resetHashToken;
      user.resetPasswordTokenExpiredAt = Date.now() + resetLifetimeMinutes * 60 * 1000;
      let saved = false;
      try {
        await user.save();
        saved = true;
      } catch (error) {
        if (!(error instanceof MongooseError.DocumentNotFoundError)) throw error;
      }

      if (saved) await emailUtils.sendEmail({
        to: user.email,
        subject: "Reset Password - Content Publishing Platform",
        text: [
          "A password reset was requested for your Content Publishing Platform account.",
          "",
          `Your one-time reset token: ${resetToken}`,
          `This token expires ${resetLifetimeMinutes} minutes after it was issued, not after the email arrives. Keep it private and use it promptly.`,
          "",
          "1. On the API host you already use, open Swagger at /api-docs.",
          "2. Under Users, open POST /api/v1/users/reset-password and select Try it out.",
          "3. In the JSON request body, paste your token into resetToken and enter your new password in newPassword. Keep the token out of the request URL, then select Execute.",
          "",
          "If you did not request a password reset, you can ignore this email.",
        ].join("\n"),
      });
    }

    return res.status(200).json({
      status: "success",
      message: "If an account exists for this email, password reset instructions will be sent.",
    });
  } catch (error) {
    res.locals.hideInternalErrorDetails = true;
    return next(error);
  }
};

exports.resetMyPassword = async (req, res, next) => {
  try {
    const resetToken = req.body?.resetToken;
    if (!resetToken) throw new AppError("reset token is required", 400);

    const newPassword = req.body?.newPassword;
    if (!newPassword) throw new AppError("new password is required", 400);

    const hashedResetToken = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    const user = await User.findOne({ resetPasswordToken: hashedResetToken }).select("+sessionGeneration");
    if (!user || user.resetPasswordToken !== hashedResetToken)
      throw new AppError("reset token is invalid", 400);

    const expiresAt = user.resetPasswordTokenExpiredAt;
    const expiresAtMs = expiresAt?.getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now())
      throw new AppError("expired password reset token", 400);

    // Keep document validation and save hooks while making the write conditional.
    user.$where = {
      deletedAt: null,
      resetPasswordToken: hashedResetToken,
      resetPasswordTokenExpiredAt: expiresAt,
      // Check the deadline at the write as well, after password validation and save hooks.
      $expr: { $gt: ["$resetPasswordTokenExpiredAt", "$$NOW"] },
    };
    user.password = newPassword;
    user.resetPasswordToken = null;
    user.resetPasswordTokenExpiredAt = null;
    invalidateDocumentSessions(user);
    try {
      await user.save();
    } catch (error) {
      if (error instanceof MongooseError.DocumentNotFoundError) {
        // The original error includes the write filter. Return only the public error.
        throw new AppError("reset token is invalid", 400);
      }
      throw error;
    }

    res.status(200).json({
      status: "success",
      message: "password resetted successfully",
    });
  } catch (error) {
    res.locals.isPasswordResetFailure = true;
    next(error);
  }
};
