const { Types } = require("mongoose");
const Post = require("../models/postModel");
const User = require("../models/userModel");

const publicPublisherFields = { _id: 1, username: 1, firstName: 1, lastName: 1 };

// Aggregation does not run the models' find middleware. Match live records
// explicitly and remove posts with no active author before paginating.
function activePublisherStages(fields = publicPublisherFields) {
  return [
    { $lookup: {
      from: User.collection.name,
      localField: "publisher",
      foreignField: "_id",
      pipeline: [{ $match: { deletedAt: null } }, { $project: fields }],
      as: "publisher",
    } },
    { $unwind: "$publisher" },
  ];
}

function findVisiblePostPage({ publisherIds, sort, page, limit }) {
  const match = { deletedAt: null };
  if (publisherIds) match.publisher = { $in: publisherIds };
  return Post.aggregate([
    { $match: match },
    ...(sort ? [{ $sort: sort }] : []),
    ...activePublisherStages(),
    { $skip: (page - 1) * limit },
    { $limit: limit },
  ]).read("primary");
}

async function findVisiblePostId(postId) {
  const [post] = await Post.aggregate([
    { $match: { _id: new Types.ObjectId(postId), deletedAt: null } },
    ...activePublisherStages({ _id: 1 }),
    { $project: { _id: 1 } },
  ]).read("primary");
  return post?._id ?? null;
}

module.exports = { activePublisherStages, findVisiblePostId, findVisiblePostPage };
