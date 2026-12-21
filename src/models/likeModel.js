const mongoose = require("mongoose");

const likeSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  post: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Post",
    required: true,
  },
}, { autoIndex: false });

likeSchema.index({ post: 1, user: 1 }, { unique: true, name: "unique_post_user_like" });

let pairIndexReady;
likeSchema.statics.ensurePairIndex = function () {
  // Build this model's index once, even when automatic indexing is disabled.
  pairIndexReady ??= this.init().then(() => this.createIndexes());
  return pairIndexReady;
};

const Like = mongoose.model("Like", likeSchema);

module.exports = Like;
