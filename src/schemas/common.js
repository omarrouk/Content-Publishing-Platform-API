const Joi = require("joi");
const usernamePolicy = require("../utils/usernamePolicy");
const passwordPolicy = require("../utils/passwordPolicy");

const objectIdSchema = Joi.string().hex().length(24).required().messages({
  "string.hex": "Provide a valid id",
  "string.length": "Provide a valid id",
  "any.required": "Provide a valid id",
});

const passwordFieldSchema = (label = "Password") => Joi.string()
  .max(passwordPolicy.maxUtf8Bytes, "utf8")
  .custom((value, helpers) => {
    // Preserve the existing minimum without changing the value passed to the controller.
    if (value.trim().length < passwordPolicy.minLength) {
      return helpers.error("string.min", { limit: passwordPolicy.minLength });
    }
    return value;
  })
  .required()
  .messages({
    ...(label === "Password" ? {} : {
      "string.base": `${label} must be a string`,
      "string.empty": `${label} is required`,
    }),
    "string.min": `${label} must be at least ${passwordPolicy.minLength} characters long`,
    "string.max": passwordPolicy.byteLimitMessage(label),
    "any.required": `${label} is required`,
  });
const passwordSchema = passwordFieldSchema();

const emailSchema = Joi.string()
  .email({ tlds: { allow: false } })
  .trim()
  .lowercase()
  .required()
  .messages({
    "string.email": "Email is not valid",
    "string.empty": "Email is required",
    "any.required": "Email is required",
  });

const stringFieldSchema = (label, { min, max, required = false } = {}) => {
  let schema = Joi.string().trim();

  if (min !== undefined) schema = schema.min(min);
  if (max !== undefined) schema = schema.max(max);
  if (required) schema = schema.required();

  return schema.messages({
    "string.base": `${label} must be a string`,
    "string.empty": `${label} is required`,
    "string.min": `${label} must be at least ${min} characters long`,
    "string.max": `${label} must not exceed ${max} characters`,
    "any.required": `${label} is required`,
  });
};

const usernameSchema = stringFieldSchema("Username", {
  min: usernamePolicy.minLength,
  max: usernamePolicy.maxLength,
})
  .custom((value) => value.toLowerCase())
  .pattern(usernamePolicy.pattern)
  .messages({ "string.pattern.base": `Invalid input data. ${usernamePolicy.invalidCharacters}` });

const requiredBody = (fields) =>
  Joi.object(fields).required().messages({ "any.required": "Request body is required" });

module.exports = {
  requiredBody,
  objectIdSchema,
  passwordSchema,
  passwordFieldSchema,
  emailSchema,
  stringFieldSchema,
  usernameSchema,
};
