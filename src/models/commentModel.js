const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema({
  publisher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  post: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Post",
    required: true,
  },
  text: {
    type: String,
    required: [true, "Provide text to your comment"],
    trim: true,
    minlength: [1, "Comment must contain one or more characters"],
    maxlength: [1000, "Comment must not exceed 1000 characters"],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  editedAt: {
    type: Date,
    default: null,
  },
  deletedAt: {
    type: Date,
    default: null,
  },
});

commentSchema.index({ post: 1, deletedAt: 1, createdAt: -1, _id: -1 });

commentSchema.pre(/^find/, function () {
  try {
    if (!this.getOptions().withDeleted) {
      this.where({ deletedAt: { $eq: null } });
    }
  } catch (error) {
    throw error;
  }
});

const Comment = mongoose.model("Comment", commentSchema);

module.exports = Comment;
