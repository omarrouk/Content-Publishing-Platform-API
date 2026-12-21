const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/userModel");
const Post = require("../models/postModel");
const Follow = require("../models/followModel");
const AppError = require("../utils/AppError");
const { invalidateDocumentSessions } = require("../utils/sessionState");
const { withUploadedImages, removeUnusedProfilePhoto } = require("../utils/imageUploads");

exports.getUserById = async (req, res, next) => {
  try {
    const userId = req.params.id;
    const { page, limit } = req.validatedQuery;
    const skip = (page - 1) * limit;
    if (!Number.isSafeInteger(skip)) throw new AppError("Page is too large", 400);

    if (!mongoose.isValidObjectId(userId)) {
      throw new AppError("provide a valid Id", 400);
    }

    const user = await User.findById(userId).select(
      "-email -loggedOutAt -resetPasswordToken -resetPasswordTokenExpiredAt -createdAt -deletedAt -__v",
    ).read("primary");
    if (!user) throw new AppError("no user found with this id", 404);

    const visiblePosts = { publisher: userId, deletedAt: { $eq: null } };
    const [posts, numOfPosts] = await Promise.all([
      Post.find(visiblePosts).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).read("primary"),
      Post.countDocuments(visiblePosts).read("primary"),
    ]);

    res.status(200).json({
      status: "success",
      message: "user account fetched successfully",
      user,
      numOfPosts,
      posts,
    });
  } catch (error) {
    next(error);
  }
};

exports.updateMyProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const updates = {};

    if (req.body.username) {
      updates.username = req.body.username;
    }
    if (req.body.firstName) {
      updates.firstName = req.body.firstName;
    }
    if (req.body.lastName) {
      updates.lastName = req.body.lastName;
    }
    if (!req.file && !Object.keys(updates).length)
      throw new AppError("Provide at least one field to update", 400);

    let oldPhoto;
    let replacementContended = false;
    const user = await withUploadedImages(req.file ? [req.file] : [], async ([profilePhoto]) => {
      if (!profilePhoto) {
        return User.findByIdAndUpdate(userId, updates, { returnDocument: "after", runValidators: true });
      }
      updates.profilePhoto = profilePhoto;

      // Replace the exact photo read here; a concurrent replacement can move that pointer.
      for (let attempt = 0; attempt < 5; attempt++) {
        const current = await User.findById(userId).select("profilePhoto").read("primary");
        if (!current) return null;
        const previous = current.profilePhoto ?? null;
        const updated = await User.findOneAndUpdate(
          { _id: userId, profilePhoto: previous },
          updates,
          { returnDocument: "after", writeConcern: { w: "majority" }, runValidators: true },
        );
        if (updated) {
          oldPhoto = previous;
          return updated;
        }
      }
      replacementContended = true;
      return null; // No write matched, so the upload helper can remove this request's new file.
    });
    if (replacementContended) throw new AppError("Something went wrong!", 500);
    if (user && oldPhoto && oldPhoto !== user.profilePhoto) await removeUnusedProfilePhoto(oldPhoto);

    res.status(200).json({
      status: "success",
      message: "profile updated successfully",
      user,
    });
  } catch (error) {
    next(error);
  }
};

exports.followUser = async (req, res, next) => {
  try {
    const followingId = req.params?.id;
    if (!followingId) throw new AppError("provide a valid follwing id", 400);

    const followerId = req.user.id;

    if (followingId === followerId) {
      throw new AppError("can`t follow yourself", 400);
    }

    const target = await User.findById(followingId).select("_id");
    if (!target) throw new AppError("no user found with this id", 404);

    const follow = await Follow.create({
      follower: followerId,
      following: followingId,
    }).catch((error) => {
      const { keyPattern } = error;
      if (
        error.code === 11000 &&
        keyPattern?.follower === 1 &&
        keyPattern?.following === 1 &&
        Object.keys(keyPattern).length === 2
      ) {
        throw new AppError("You already follow this user", 409);
      }
      throw error;
    });

    res.status(201).json({
      status: "success",
      message: "follow created successfully",
      follow,
    });
  } catch (error) {
    next(error);
  }
};

exports.unfollowUser = async (req, res, next) => {
  try {
    const followingId = req.params?.id;
    if (!followingId) throw new AppError("provide a valid follwing id", 400);

    const followerId = req.user.id;

    if (followingId === followerId) {
      throw new AppError("can`t unfollow yourself", 400);
    }

    await Follow.findOneAndDelete({
      follower: followerId,
      following: followingId,
    });

    res.status(200).json({
      status: "success",
      message: "unfollowed successfully",
      follow: null,
    });
  } catch (error) {
    next(error);
  }
};

exports.changeMyPassword = async (req, res, next) => {
  try {
    const currentPassword = req.body?.currentPassword;
    if (!currentPassword)
      throw new AppError("enter your current password", 400);

    const newPassword = req.body?.newPassword;
    if (!newPassword) throw new AppError("enter the new password", 400);

    if (currentPassword === newPassword)
      throw new AppError("can`t use the same password", 400);

    const userId = req.user.id;
    const user = await User.findById(userId).select("+password +sessionGeneration");

    const isCurrentPassword = await bcrypt.compare(
      currentPassword,
      user.password,
    );

    if (!isCurrentPassword)
      throw new AppError("current password is wrong", 401);

    user.password = newPassword;
    invalidateDocumentSessions(user);
    await user.save();

    res.status(200).json({
      status: "success",
      message: "Password changed successfully",
    });
  } catch (error) {
    next(error);
  }
};

exports.updateUserRole = async (req, res, next) => {
  try {
    const userId = req.params?.id;
    if (!userId) throw new AppError("provide a valid user id", 400);

    const requestedRole = req.body?.newRole;
    const userRole =
      typeof requestedRole === "string" ? requestedRole.toUpperCase() : undefined;
    if (!userRole || !["ADMIN", "USER"].includes(userRole))
      throw new AppError("provide a valid user role", 400);

    const user = await User.findByIdAndUpdate(
      userId,
      { role: userRole },
      { returnDocument: "after" },
    );

    if (!user) throw new AppError("no user found with this id", 404);

    res.status(200).json({
      status: "success",
      message: "user role updated successfully",
      user,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteUserAccount = async (req, res, next) => {
  try {
    const userId = req.params?.id;
    if (!userId) throw new AppError("provide a valid user id", 400);

    const user = await User.findByIdAndUpdate(
      userId,
      { deletedAt: Date.now() },
      { returnDocument: "after" },
    );

    if (!user) throw new AppError("no user found with this id", 404);

    res.status(200).json({
      status: "success",
      message: "user deleted successfully",
      //TODO remove user
      user,
    });
  } catch (error) {
    next(error);
  }
};
