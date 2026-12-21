const mongoose = require("mongoose");
const validator = require("validator");
const bcrypt = require("bcryptjs");
const usernamePolicy = require("../utils/usernamePolicy");
const passwordPolicy = require("../utils/passwordPolicy");

const pendingEmailChangeSchema = new mongoose.Schema({
  requestId: { type: mongoose.Schema.Types.ObjectId, required: true },
  newEmail: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  ready: { type: Boolean, required: true },
  authorizedLogoutAt: { type: Date, default: null },
  authorizedSessionGeneration: { type: Number, default: 0 },
  oldProof: { type: String, default: null },
  newProof: { type: String, default: null },
}, { _id: false });

const userSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    minlength: usernamePolicy.minLength,
    maxlength: usernamePolicy.maxLength,
    unique: true,
    trim: true,
    lowercase: true,
    match: [usernamePolicy.pattern, usernamePolicy.invalidCharacters],
  },
  email: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    lowercase: true,
    validate: [validator.isEmail, "Provide a valid email address"],
  },
  password: {
    type: String,
    required: true,
    minlength: passwordPolicy.minLength,
    validate: [
      { validator: passwordPolicy.withinByteLimit, message: passwordPolicy.byteLimitMessage() },
      {
        // Surrounding whitespace cannot satisfy the strength rule, but the save hook uses it verbatim.
        validator: (value) => validator.isStrongPassword(value.trim()),
        message: "Password must be at least 8 characters long and include uppercase letters, lowercase letters, numbers, and symbols",
      },
    ],
    select: false,
  },
  firstName: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 50,
  },
  lastName: {
    type: String,
    required: true,
    trim: true,
    minlength: 3,
    maxlength: 50,
  },
  profilePhoto: {
    type: String,
    default: null,
  },
  role: {
    type: String,
    enum: ["USER", "ADMIN"],
    default: "USER",
  },
  loggedOutAt: {
    type: Date,
    default: null,
  },
  sessionGeneration: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger, select: false },
  pendingEmailChange: { type: pendingEmailChangeSchema, select: false },
  resetPasswordToken: {
    type: String,
    default: null,
  },
  resetPasswordTokenExpiredAt: {
    type: Date,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
});

userSchema.index({ profilePhoto: 1, deletedAt: 1 });

userSchema.set("toJSON", {
  transform(_document, result) {
    delete result.sessionGeneration;
    delete result.pendingEmailChange;
    delete result.resetPasswordToken;
    delete result.resetPasswordTokenExpiredAt;
    return result;
  },
});

userSchema.pre("save", async function () {
  try {
    if (!this.isModified("password")) return;

    const hashedPassword = await bcrypt.hash(this.password, 12);
    this.password = hashedPassword;
  } catch (error) {
    throw error;
  }
});

userSchema.pre(/^find/, function () {
  try {
    if (!this.getOptions().withDeleted) {
      this.where({ deletedAt: { $eq: null } });
    }
  } catch (error) {
    throw error;
  }
});

const User = mongoose.model("User", userSchema);

module.exports = User;
