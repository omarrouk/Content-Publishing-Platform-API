const AppError = require("../utils/AppError");
const {
  handleCastErrorDB,
  handleDuplicateFieldsDB,
  handleValidationErrorDB,
} = require("../utils/dbErrorHandlers");

const handleMulter = (err) => {
  const messages = {
    LIMIT_UNEXPECTED_FILE: "Unexpected upload field. Please check the field name.",
    LIMIT_FILE_SIZE: "File is too large.",
    LIMIT_FILE_COUNT: "Too many images in this upload.",
    LIMIT_FIELD_COUNT: "Too many text fields in this upload.",
    LIMIT_FIELD_KEY: "Upload field name is too long.",
    LIMIT_FIELD_VALUE: "Upload text field is too large.",
    LIMIT_PART_COUNT: "Too many multipart sections in this upload.",
    MISSING_FIELD_NAME: "Upload field name is required.",
  };
  return new AppError(messages[err.code] || err.message, 400);
};

const parserErrors = new Map([
  ["entity.parse.failed", [400, "Invalid JSON body."]],
  ["request.size.invalid", [400, "Invalid request body size."]],
  ["request.aborted", [400, "Request body was interrupted."]],
  ["entity.too.large", [413, "JSON body is too large."]],
  ["charset.unsupported", [415, "Unsupported JSON charset."]],
  ["encoding.unsupported", [415, "Unsupported JSON content encoding."]],
]);

const errorHandler = (err, req, res, next) => {
  const isProd = process.env.NODE_ENV === "production";
  const hideInternalDetails = res.locals?.hideInternalErrorDetails;

  // Keep password-reset failures generic in production.
  if (hideInternalDetails && isProd) {
    return res.status(500).json({
      status: "error",
      message: "Something went wrong!",
    });
  }

  let error = err;
  if (!hideInternalDetails) {
    if (err.name === "CastError") error = handleCastErrorDB(err);
    else if (err.code === 11000) error = handleDuplicateFieldsDB(err);
    else if (err.name === "ValidationError") error = handleValidationErrorDB(err);
    else if (err.name === "MulterError") error = handleMulter(err);
  }

  const parserError = !hideInternalDetails && parserErrors.get(err.type);
  const knownParserError = parserError && err.statusCode === parserError[0];
  const statusCode = hideInternalDetails
    ? 500
    : knownParserError
      ? parserError[0]
      : error.isOperational
        ? error.statusCode || 500
        : 500;
  const message = knownParserError
    ? (isProd ? parserError[1] : err.message)
    : (error.isOperational || !isProd ? error.message : "Something went wrong!");
  const body = {
    status: statusCode >= 500 ? "error" : "fail",
    message,
  };
  if (!isProd) body.stack = err.stack;
  if (isProd && !error.isOperational && !knownParserError) {
    if (res.locals?.isPasswordResetFailure) {
      console.error("PASSWORD_RECOVERY_RESET_FAILED");
    } else {
      console.error("ERROR: ", error);
    }
  }

  return res.status(statusCode).json(body);
};

module.exports = errorHandler;
