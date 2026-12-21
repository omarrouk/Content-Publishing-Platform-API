const lodash = require("lodash");
const { Types } = require("mongoose");
const Post = require("../models/postModel");
const Follow = require("../models/followModel");
const Like = require("../models/likeModel");
const Comment = require("../models/commentModel");
const AppError = require("../utils/AppError");
const { withUploadedImages } = require("../utils/imageUploads");

const postVisibility = require("../utils/postVisibility");

exports.getRandomUsersPosts = async (req, res, next) => {
  try {
    const { page = 1, limit = 10, newestFirst = false } = req.validatedQuery;
    let posts = await postVisibility.findVisiblePostPage({
      sort: newestFirst ? { createdAt: -1, _id: -1 } : null, page, limit,
    });

    if (!newestFirst) {
      posts = lodash.shuffle(posts);
    }

    res.status(200).json({
      status: "success",
      message: "posts fetched successfully",
      length: posts.length,
      posts,
    });
  } catch (error) {
    next(error);
  }
};

exports.createPost = async (req, res, next) => {
  try {
    const { text } = req.body;

    if (!text) throw new AppError("please provide a text of your post", 400);

    const publisherId = req.user.id;

    const post = await withUploadedImages(req.files || [], (paths) =>
      Post.create({ publisher: publisherId, text, photos: req.files ? paths : undefined }),
    );

    res.status(201).json({
      status: "success",
      message: "post created successfully",
      post,
    });
  } catch (error) {
    next(error);
  }
};

exports.getMyFollowingsPosts = async (req, res, next) => {
  try {
    const user = req.user;

    const myFollowings = await Follow.find({ follower: user.id }).select(
      "following",
    );

    const myFollowingsIds = myFollowings.map(
      (followingRecord) => followingRecord.following,
    );

    const { page = 1, limit = 10, newestFirst = true } = req.validatedQuery;

    const direction = newestFirst ? -1 : 1;
    const posts = await postVisibility.findVisiblePostPage({
      publisherIds: myFollowingsIds, sort: { createdAt: direction, _id: direction }, page, limit,
    });

    res.status(200).json({
      status: "success",
      message: "followings posts fetched successfully",
      posts,
    });
  } catch (error) {
    next(error);
  }
};

exports.editMyPost = async (req, res, next) => {
  try {
    const postId = req.params?.id;
    if (!postId) throw new AppError("provide post id", 400);

    const updatedText = req.body?.text;
    if (!updatedText) throw new AppError("provide the updated post text", 400);

    const post = await Post.findOneAndUpdate(
      {
        _id: postId,
        publisher: req.user.id,
      },
      {
        text: updatedText,
        editedAt: Date.now(),
      },
      { returnDocument: "after", runValidators: true },
    );

    if (!post)
      throw new AppError("this user does not have a post with this id", 404);

    res.status(200).json({
      status: "success",
      message: "edits are applied successfully",
      post,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteMyPost = async (req, res, next) => {
  try {
    const postId = req.params?.id;
    if (!postId) throw new AppError("provide a post id", 400);

    const post = await Post.findOneAndUpdate(
      {
        _id: postId,
        publisher: req.user.id,
      },
      {
        deletedAt: Date.now(),
      },
      { returnDocument: "after" },
    );

    if (!post)
      throw new AppError("this user does not have a post with this id", 404);

    res.status(200).json({
      status: "success",
      message: "post deleted successfully",
      //TODO remove post
      post,
    });
  } catch (error) {
    next(error);
  }
};

async function likePairFor(req) {
  const postId = req.params?.id;
  if (!postId) throw new AppError("provide a post id", 400);

  const post = await postVisibility.findVisiblePostId(postId);
  if (!post) throw new AppError("no post found with this id", 404);

  try {
    await Like.ensurePairIndex();
  } catch (error) {
    throw new Error("Could not initialize the unique post-like index", { cause: error });
  }
  return { post: postId, user: req.user.id };
}

exports.getOwnLike = async (req, res, next) => {
  try {
    const state = await postVisibility.findVisiblePostLike(req.params.id, req.user.id);
    if (!state) throw new AppError("no post found with this id", 404);
    res.set("Cache-Control", "private, no-store").status(200).json({
      status: "success", message: "like status fetched successfully", liked: state.liked,
    });
  } catch (error) {
    next(error);
  }
};

exports.setLike = async (req, res, next) => {
  try {
    const pair = await likePairFor(req);
    // The equality filter supplies the indexed fields on insert. Do not change those fields in the update.
    const like = await Like.findOneAndUpdate(pair, { $setOnInsert: { __v: 0 } }, {
      upsert: true,
      returnDocument: "after",
    });
    res.status(200).json({ status: "success", message: "post liked successfully", like });
  } catch (error) {
    next(error);
  }
};

exports.removeLike = async (req, res, next) => {
  try {
    const pair = await likePairFor(req);
    await Like.deleteOne(pair);
    res.status(200).json({ status: "success", message: "like removed successfully", like: null });
  } catch (error) {
    next(error);
  }
};

exports.listComments = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { cursor, limit } = req.validatedQuery;
    const criteria = { deletedAt: null };
    if (cursor) {
      criteria.$or = [
        { createdAt: { $lt: cursor.createdAt } },
        { createdAt: cursor.createdAt, _id: { $lt: new Types.ObjectId(cursor.id) } },
      ];
    }

    const [post] = await Post.aggregate([
      { $match: { _id: new Types.ObjectId(id), deletedAt: null } },
      ...postVisibility.activePublisherStages({ _id: 1 }),
      { $lookup: {
        from: Comment.collection.name,
        localField: "_id",
        foreignField: "post",
        pipeline: [
          { $match: criteria },
          { $sort: { createdAt: -1, _id: -1 } },
          ...postVisibility.activePublisherStages(),
          { $limit: limit + 1 },
          { $project: { _id: 1, text: 1, createdAt: 1, editedAt: 1, publisher: 1 } },
        ],
        as: "comments",
      } },
      { $project: { comments: 1 } },
    ]).read("primary");
    if (!post) throw new AppError("no post found with this id", 404);
    const comments = post.comments.slice(0, limit);
    const last = comments.at(-1);
    const nextCursor = post.comments.length > limit ? `${last.createdAt.toISOString()}_${last._id}` : null;
    res.set("Cache-Control", "no-store").status(200).json({
      status: "success", message: "comments fetched successfully", length: comments.length, comments, nextCursor,
    });
  } catch (error) {
    next(error);
  }
};

exports.addComment = async (req, res, next) => {
  try {
    const postId = req.params?.id;
    if (!postId) throw new AppError("provide post id", 400);

    const { text } = req.body;
    if (!text) throw new AppError("provide a comment", 400);

    const post = await postVisibility.findVisiblePostId(postId);
    if (!post) throw new AppError("no post found with this id", 404);

    const userId = req.user.id;

    const comment = await Comment.create({
      publisher: userId,
      post: postId,
      text,
    });

    res.status(201).json({
      status: "success",
      message: "comment created successfully",
      comment,
    });
  } catch (error) {
    next(error);
  }
};

exports.editMyComment = async (req, res, next) => {
  try {
    const { postId, commentId } = req.params;
    if (!postId || !commentId)
      throw new AppError("post id & comment id are required", 400);

    const updatedText = req.body?.text;
    if (!updatedText)
      throw new AppError("provide the updated comment updatedText", 400);

    const userId = req.user.id;
    const notFound = "no comment found. check the entered data";
    const post = await postVisibility.findVisiblePostId(postId);
    if (!post) throw new AppError(notFound, 404);

    const comment = await Comment.findOneAndUpdate(
      {
        _id: commentId,
        post: postId,
        publisher: userId,
      },
      {
        text: updatedText,
        editedAt: Date.now(),
      },
      {
        returnDocument: "after",
        runValidators: true,
      },
    );

    if (!comment)
      throw new AppError(notFound, 404);

    res.status(200).json({
      status: "success",
      message: "comment edited successfully",
      comment,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteMyComment = async (req, res, next) => {
  try {
    const { postId, commentId } = req.params;
    if (!postId || !commentId)
      throw new AppError("post id & comment id are required", 400);

    const comment = await Comment.findOneAndUpdate(
      {
        _id: commentId,
        post: postId,
        publisher: req.user.id,
      },
      {
        deletedAt: Date.now(),
      },
      { returnDocument: "after" },
    );

    if (!comment)
      throw new AppError(
        "this user does not have a comment with this id on this post",
        404,
      );

    res.status(200).json({
      status: "success",
      message: "comment deleted successfully",
      comment,
    });
  } catch (error) {
    next(error);
  }
};

exports.deleteUserPost = async (req, res, next) => {
  try {
    const postId = req.params?.postId;
    if (!postId) throw new AppError("provide a valid post id", 400);

    const post = await Post.findByIdAndUpdate(
      postId,
      {
        deletedAt: Date.now(),
      },
      {
        returnDocument: "after",
      },
    );

    if (!post) throw new AppError("no post found with this id", 404);

    res.status(200).json({
      status: "success",
      message: "post deleted successfully",
      //TODO remove post
      post,
    });
  } catch (error) {
    next(error);
  }
};
