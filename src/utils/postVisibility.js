const { Types } = require("mongoose");
const Post = require("../models/postModel");
const Like = require("../models/likeModel");
const User = require("../models/userModel");

const publicPublisherFields = { _id: 1, username: 1, firstName: 1, lastName: 1 };

// Aggregation does not run the models' find middleware. Match live records
// explicitly and remove posts with no active author before paginating.
function activeAccountStages(field, fields) {
  return [
    { $lookup: {
      from: User.collection.name,
      localField: field,
      foreignField: "_id",
      pipeline: [{ $match: { deletedAt: null } }, { $project: fields }],
      as: field,
    } },
    { $unwind: `$${field}` },
  ];
}

function activePublisherStages(fields = publicPublisherFields) {
  return activeAccountStages("publisher", fields);
}

function activeLikeCountStages() {
  return [
    { $lookup: {
      from: Like.collection.name,
      localField: "_id",
      foreignField: "post",
      pipeline: [...activeAccountStages("user", { _id: 1 }), { $count: "count" }],
      as: "likeSummary",
    } },
    { $set: { likeCount: { $ifNull: [{ $first: "$likeSummary.count" }, 0] } } },
    { $unset: "likeSummary" },
  ];
}

function findVisiblePostPage({ publisherIds, sort, page, limit }) {
  const match = { deletedAt: null };
  if (publisherIds) match.publisher = { $in: publisherIds };
  const query = Post.aggregate([
    { $match: match },
    ...(sort ? [{ $sort: sort }] : []),
    ...activePublisherStages(),
    { $skip: (page - 1) * limit },
    { $limit: limit },
    // Enrich only the selected page; counts must never change membership or order.
    ...activeLikeCountStages(),
  ]).read("primary");
  // The public shuffled mode has always selected a natural-order page before shuffling.
  // Do not let a chronological index silently change which posts reach that page.
  if (!publisherIds && !sort) query.hint({ $natural: 1 });
  return query;
}

async function findVisiblePostId(postId) {
  const [post] = await Post.aggregate([
    { $match: { _id: new Types.ObjectId(postId), deletedAt: null } },
    ...activePublisherStages({ _id: 1 }),
    { $project: { _id: 1 } },
  ]).read("primary");
  return post?._id ?? null;
}

async function findVisiblePostLike(postId, userId) {
  const [post] = await Post.aggregate([
    { $match: { _id: new Types.ObjectId(postId), deletedAt: null } },
    ...activePublisherStages({ _id: 1 }),
    { $lookup: {
      from: Like.collection.name,
      localField: "_id",
      foreignField: "post",
      pipeline: [
        { $match: { user: new Types.ObjectId(userId) } },
        ...activeAccountStages("user", { _id: 1 }),
        { $limit: 1 },
        { $project: { _id: 1 } },
      ],
      as: "ownLike",
    } },
    { $project: { _id: 0, liked: { $gt: [{ $size: "$ownLike" }, 0] } } },
  ]).read("primary");
  return post ?? null;
}

module.exports = { activePublisherStages, findVisiblePostId, findVisiblePostLike, findVisiblePostPage };
