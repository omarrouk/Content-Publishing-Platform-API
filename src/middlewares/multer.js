const multer = require("multer");
const AppError = require("../utils/AppError");
const { imageTypeFor, UNSUPPORTED_IMAGE, MAX_IMAGE_BYTES } = require("../utils/imageUploads");

const MAX_POST_PHOTOS = 4;
const MAX_TEXT_FIELDS = 8;

// Keep the raw input in request-local memory, never in the public directory.
function imageUpload(fileCount) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_BYTES, // Multer limits are inclusive.
      files: fileCount,
      fields: MAX_TEXT_FIELDS,
      fieldNameSize: 100,
      fieldSize: 1024 * 1024 - 1, // Keep the existing exclusive 1 MiB text bound.
      parts: fileCount + MAX_TEXT_FIELDS + 1,
    },
    fileFilter(_req, file, cb) {
      const type = imageTypeFor(file.originalname);
      if (!type || file.mimetype !== type.mime) {
        return cb(new AppError(UNSUPPORTED_IMAGE, 400));
      }
      cb(null, true);
    },
  });
}

exports.uploadPostPhotos = imageUpload(MAX_POST_PHOTOS).array("photos", MAX_POST_PHOTOS);
exports.uploadProfilePhoto = imageUpload(1).single("profilePhoto");
