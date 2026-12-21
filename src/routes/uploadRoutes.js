const fs = require("node:fs/promises");
const path = require("node:path");
const express = require("express");
const mongoose = require("mongoose");
const Post = require("../models/postModel");
const User = require("../models/userModel");
const AppError = require("../utils/AppError");
const { activePublisherStages } = require("../utils/postVisibility");

const router = express.Router();
const uploadsRoot = path.resolve("uploads");
const visibilityTimeoutMs = 750;

async function resolveUpload(requestPath) {
  let requested;
  try {
    requested = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (!requested.startsWith("/") || requested.endsWith("/")) return null;
  const parts = requested.split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part.startsWith(".") || part.includes("\\") || part.includes("\0"))) {
    return null;
  }

  try {
    const root = await fs.realpath(uploadsRoot);
    const file = await fs.realpath(path.join(root, ...parts));
    const resolved = path.relative(root, file);
    const resolvedParts = resolved.split(path.sep);
    if (path.isAbsolute(resolved) || resolvedParts.some((part) => part.startsWith("."))) return null;
    if (!(await fs.stat(file)).isFile()) return null;

    // Check both the stored URL form and the actual file's canonical name.
    const keys = new Set();
    for (const segments of [parts, resolvedParts]) {
      keys.add(path.posix.join("uploads", ...segments));
      keys.add(path.win32.join("uploads", ...segments));
    }
    return { file, keys: [...keys] };
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "ENAMETOOLONG"].includes(error.code)) return null;
    throw error;
  }
}

async function isPublicUpload(keys) {
  const { db, readyState } = mongoose.connection;
  if (readyState !== 1 || !db) throw new Error("MongoDB is not connected");
  const options = {
    readPreference: "primary",
    timeoutMS: visibilityTimeoutMs,
    signal: AbortSignal.timeout(visibilityTimeoutMs),
  };
  const posts = db.collection(Post.collection.name);
  const postReference = { photos: { $in: keys } };
  const [visiblePost] = await posts.aggregate([
    { $match: { ...postReference, deletedAt: null } },
    ...activePublisherStages({ _id: 1 }),
    { $limit: 1 },
    { $project: { _id: 1 } },
  ], options).toArray();
  if (visiblePost) return true;

  const profiles = db.collection(User.collection.name);
  const profileReference = { profilePhoto: { $in: keys } };
  const profile = await profiles.findOne(profileReference, {
    ...options, sort: { deletedAt: 1 }, projection: { deletedAt: 1 },
  });
  if (profile) return profile.deletedAt == null;

  // Preserve legacy availability only when neither collection has a known reference.
  const hiddenPost = await posts.findOne(postReference, { ...options, projection: { _id: 1 } });
  return !hiddenPost;
}

/**
 * @swagger
 * /uploads/{filename}:
 *   get:
 *     tags: [Uploads]
 *     summary: Read a saved image
 *     description: >-
 *       Existing image URLs do not change. An image with only hidden references, such as a deleted
 *       post or a deleted account's post or profile, is unavailable but the file is retained.
 *       Visible post and active profile references keep shared images accessible. Files with no
 *       known post or profile references keep their prior availability. If visibility cannot be checked, file contents are not returned. Previously
 *       downloaded or cached copies cannot be recalled.
 *     parameters:
 *       - in: path
 *         name: filename
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Image contents. Cached copies must be revalidated before reuse.
 *         content:
 *           image/jpeg: { schema: { type: string, format: binary } }
 *           image/png: { schema: { type: string, format: binary } }
 *           image/webp: { schema: { type: string, format: binary } }
 *       206:
 *         description: The requested byte range of an available file.
 *       304:
 *         description: An available file has not changed since the conditional request's validator.
 *       400:
 *         description: Invalid JSON request body, if one was submitted.
 *         content:
 *           application/json:
 *             examples:
 *               invalidJson:
 *                 value: { status: fail, message: Invalid JSON body. }
 *               invalidRequestSize:
 *                 value: { status: fail, message: Invalid request body size. }
 *               interruptedRequest:
 *                 value: { status: fail, message: Request body was interrupted. }
 *       404:
 *         description: File not available, including a missing image or one with only hidden references.
 *         content:
 *           application/json:
 *             example: { status: fail, message: Route Not Found }
 *       413:
 *         $ref: '#/components/responses/JsonBodyTooLarge'
 *       415:
 *         $ref: '#/components/responses/UnsupportedJson'
 *       500:
 *         $ref: '#/components/responses/UnexpectedServerError'
 *       503:
 *         description: Visibility could not be checked. Try again after the database is available.
 *         content:
 *           application/json:
 *             example: { status: error, message: Image availability could not be checked. }
 *   head:
 *     tags: [Uploads]
 *     summary: Read the headers for a saved image
 *     description: Applies the same availability check as GET and never returns a response body.
 *     parameters:
 *       - in: path
 *         name: filename
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Image headers only.
 *       206:
 *         description: Headers for the requested byte range.
 *       304:
 *         description: An available file has not changed since the conditional request's validator.
 *       400:
 *         description: Invalid JSON request body, if one was submitted.
 *       404:
 *         description: File not available, including a missing image or one with only hidden references.
 *       413:
 *         description: JSON request body too large, if one was submitted.
 *       415:
 *         description: Unsupported JSON encoding, if a request body was submitted.
 *       500:
 *         description: An unexpected server error occurred.
 *       503:
 *         description: Visibility could not be checked. Try again after the database is available.
 */
router.use(async (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();

  res.set("Cache-Control", "no-store");
  const upload = await resolveUpload(req.path);
  if (!upload) return next();

  let available;
  try {
    available = await isPublicUpload(upload.keys);
  } catch {
    return next(new AppError("Image availability could not be checked.", 503));
  }
  if (!available) return next();

  res.set("Cache-Control", "public, max-age=0, must-revalidate");
  res.sendFile(upload.file, { cacheControl: false }, (error) => {
    if (!error) return;
    if (res.headersSent) return next(error);
    res.set("Cache-Control", "no-store");
    if (error.code === "ENOENT") return next();
    return next(error);
  });
});

module.exports = router;
