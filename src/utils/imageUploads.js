const { randomInt } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const sharp = require("sharp");
const AppError = require("./AppError");
const Post = require("../models/postModel");
const User = require("../models/userModel");

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_000_000;
const MAX_IMAGE_DIMENSION = 8192;
const UNSUPPORTED_IMAGE = "Only images (jpeg, jpg, png, webp) are allowed!";
const INVALID_IMAGE = "Invalid image or image exceeds the supported limits.";
const publicDir = "uploads";
const privateDir = ".upload-staging";
const jpeg = { format: "jpeg", mime: "image/jpeg" };
const types = new Map([
  [".jpeg", jpeg], [".jpg", jpeg],
  [".png", { format: "png", mime: "image/png" }],
  [".webp", { format: "webp", mime: "image/webp" }],
]);

const imageTypeFor = (filename) => types.get(path.extname(filename).toLowerCase());

async function encodeImage(file) {
  const type = imageTypeFor(file.originalname);
  if (!type) throw new AppError(UNSUPPORTED_IMAGE, 400);
  const image = sharp(file.buffer, { limitInputPixels: MAX_IMAGE_PIXELS });
  let output;
  try {
    const { format, width, height } = await image.metadata();
    if (format !== type.format || !width || !height ||
        width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION ||
        width * height > MAX_IMAGE_PIXELS) {
      throw new Error("Invalid image format or dimensions");
    }
    // Force a full decode of the published frame and keep only re-encoded bytes.
    // Sharp's default metadata behavior strips EXIF and other source metadata.
    output = await image.autoOrient().toFormat(type.format).toBuffer();
  } catch {
    throw new AppError(INVALID_IMAGE, 400);
  }
  if (output.length > MAX_IMAGE_BYTES) throw new AppError("File is too large.", 400);
  return output;
}

async function publishImage(tempFile, originalName) {
  // Retain the existing timestamp/random prefix and original basename.
  const name = path.basename(originalName).replaceAll(" ", "-");
  for (let attempt = 0; attempt < 5; attempt++) {
    const destination = path.join(publicDir, `${Date.now()}-${randomInt(1001)}-${name}`);
    try {
      // Same filesystem, atomic and exclusive. Never overwrite an existing image.
      await fs.link(tempFile, destination);
      return destination;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }
  throw new Error("Could not allocate an image filename");
}

function rejectedWithoutWrite(err) {
  return err instanceof mongoose.Error.ValidationError ||
    err instanceof mongoose.Error.CastError ||
    (err instanceof mongoose.mongo.MongoServerError && [11000, 121].includes(err.code));
}

async function cleanup(remove, kind) {
  try {
    await remove();
  } catch (err) {
    // Don't hide the original failure or change a committed response.
    console.error(`Unable to remove ${kind}`, err.code || err.name);
  }
}

async function withUploadedImages(files, writeRecord) {
  if (files.length === 0) return writeRecord([]);
  const published = [];
  let staging;
  let keepPublished = false;
  try {
    await fs.mkdir(privateDir, { recursive: true, mode: 0o700 });
    staging = await fs.mkdtemp(path.join(privateDir, "request-"));
    const prepared = [];
    for (const [index, file] of files.entries()) {
      if (Buffer.byteLength(path.basename(file.originalname)) > 220) {
        throw new AppError("Image filename is too long.", 400);
      }
      const normalized = await encodeImage(file);
      const tempFile = path.join(staging, String(index));
      await fs.writeFile(tempFile, normalized, { mode: 0o600, flag: "wx" });
      prepared.push({ tempFile, name: file.originalname });
    }
    await fs.mkdir(publicDir, { recursive: true });
    for (const { tempFile, name } of prepared) {
      published.push(await publishImage(tempFile, name));
    }

    // Once a write starts, keep the image unless rejection is certain.
    // A lost response to MongoDB doesn't tell us whether the write committed.
    keepPublished = true;
    try {
      const record = await writeRecord(published);
      if (record === null) keepPublished = false;
      return record;
    } catch (err) {
      if (rejectedWithoutWrite(err)) keepPublished = false;
      throw err;
    }
  } finally {
    if (staging) {
      await cleanup(() => fs.rm(staging, { recursive: true, force: true }), "staged images");
    }
    if (!keepPublished) {
      for (const filename of published) {
        await cleanup(() => fs.rm(filename, { force: true }), "published image");
      }
    }
  }
}

async function removeUnusedProfilePhoto(storedPath) {
  // Only unlink ordinary files with the naming format used by this uploader.
  const match = /^uploads[\\/](\d{13}-(\d{1,4})-[^\\/\0]+)$/.exec(storedPath);
  if (!match || Number(match[2]) > 1000 || !imageTypeFor(match[1])) return;

  const filename = path.join(publicDir, match[1]);
  const keys = [path.posix.join(publicDir, match[1]), path.win32.join(publicDir, match[1])];
  await cleanup(async () => {
    try {
      const candidate = await fs.lstat(filename);
      if (!candidate.isFile()) return;

      const { db, readyState } = mongoose.connection;
      if (readyState !== 1 || !db) throw new Error("Photo references unavailable");
      const options = { projection: { _id: 1 }, readPreference: "primary", timeoutMS: 750 };
      // Retain references from soft-deleted records too, since they can be restored.
      const [user, post] = await Promise.all([
        db.collection(User.collection.name).findOne({ profilePhoto: { $in: keys } }, options),
        db.collection(Post.collection.name).findOne({ photos: { $in: keys } }, options),
      ]);
      if (user || post) return;

      // Upload paths aren't reassigned by the API. Skip if the storage entry changed meanwhile.
      const current = await fs.lstat(filename);
      if (!current.isFile() || current.dev !== candidate.dev || current.ino !== candidate.ino) return;
      await fs.unlink(filename);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }, "replaced profile photo");
}

module.exports = { imageTypeFor, UNSUPPORTED_IMAGE, MAX_IMAGE_BYTES, withUploadedImages, removeUnusedProfilePhoto };
