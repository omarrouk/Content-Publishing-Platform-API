const multer = require("multer");
const AppError = require("../utils/AppError");
const { multipartLimits, multipartStream } = require("./multipartEnvelope");
const { imageTypeFor, UNSUPPORTED_IMAGE, MAX_IMAGE_BYTES } = require("../utils/imageUploads");

const MAX_POST_PHOTOS = 4;
const MAX_TEXT_FIELDS = 8;
const MiB = 1024 * 1024;
const MAX_FIELD_BYTES = MiB - 1;
const ENVELOPE_FRAMING_BYTES = MiB;

// Keep the raw input in request-local memory, never in the public directory.
function imageUpload(fileCount) {
  // Round the full allowed parts budget up to MiB, with a MiB for MIME framing.
  const maxBytes = fileCount * MAX_IMAGE_BYTES + MAX_TEXT_FIELDS * MiB + ENVELOPE_FRAMING_BYTES;
  return multer({
    storage: multer.memoryStorage(),
    limits: multipartLimits(maxBytes, {
      fileSize: MAX_IMAGE_BYTES, // Multer limits are inclusive.
      files: fileCount,
      fields: MAX_TEXT_FIELDS,
      fieldNameSize: 100,
      fieldSize: MAX_FIELD_BYTES,
      parts: fileCount + MAX_TEXT_FIELDS + 1,
    }),
    streamHandler: multipartStream(maxBytes),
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
