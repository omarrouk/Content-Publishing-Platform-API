const mongoose = require("mongoose");

const postSchema = new mongoose.Schema({
  publisher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  text: {
    type: String,
    trim: true,
    minlength: [1, "Post must contain one or more characters"],
    maxlength: [5000, "Post text must not exceed 5000 characters"],
    required: [true, "Provide text to your post"],
  },
  photos: {
    type: [
      {
        type: String,
      },
    ],
    default: null,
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

postSchema.index({ photos: 1, deletedAt: 1 });
postSchema.index({ publisher: 1, deletedAt: 1, createdAt: -1, _id: -1 }, { name: "profile_visible_post_order" });
postSchema.index({ createdAt: -1, _id: -1 }, {
  name: "visible_post_chronology",
  partialFilterExpression: { deletedAt: null },
});

postSchema.pre(/^find/, function () {
  try {
    if (!this.getOptions().withDeleted) {
      this.where({ deletedAt: { $eq: null } });
    }
  } catch (error) {
    throw error;
  }
});

const Post = mongoose.model("Post", postSchema);

module.exports = Post;
