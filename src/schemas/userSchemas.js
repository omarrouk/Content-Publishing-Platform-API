const Joi = require("joi");
const {
  objectIdSchema,
  passwordSchema,
  passwordFieldSchema,
  emailSchema,
  stringFieldSchema,
  requiredBody,
  usernameSchema,
} = require("./common");

const updateProfileSchema = Joi.object({
  username: usernameSchema,
  email: Joi.forbidden().messages({ "any.unknown": "Use the email change request to update your email." }),
  firstName: stringFieldSchema("First name", { min: 3, max: 50 }),
  lastName: stringFieldSchema("Last name", { min: 3, max: 50 }),
});

const currentPasswordSchema = passwordFieldSchema("Current password");

const requestEmailChangeSchema = requiredBody({ currentPassword: currentPasswordSchema, newEmail: emailSchema });
const confirmEmailChangeSchema = requiredBody({
  confirmation: Joi.string().pattern(/^[a-f0-9]{64}$/).required().messages({
    "any.required": "Email confirmation is required.",
    "string.empty": "Email confirmation is required.",
    "string.base": "Email confirmation is invalid or has expired.",
    "string.pattern.base": "Email confirmation is invalid or has expired.",
  }),
});

const changePasswordSchema = Joi.object({
  currentPassword: currentPasswordSchema,
  newPassword: passwordSchema,
});

const userIdSchema = Joi.object({
  id: objectIdSchema,
});

const userProfileQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1).messages({
    "number.base": "Page must be a number",
    "number.integer": "Page must be an integer",
    "number.min": "Page must be at least 1",
    "number.unsafe": "Page is too large",
  }),
  limit: Joi.number().integer().min(1).max(100).default(10).messages({
    "number.base": "Limit must be a number",
    "number.integer": "Limit must be an integer",
    "number.min": "Limit must be at least 1",
    "number.max": "Limit must be at most 100",
  }),
});

const updateUserRoleSchema = {
  params: Joi.object({
    id: objectIdSchema,
  }),
  body: Joi.object({
    newRole: Joi.string()
      .trim()
      .uppercase()
      .valid("ADMIN", "USER")
      .required()
      .messages({
        "any.only": "Role must be either ADMIN or USER",
        "any.required": "Role is required",
      }),
  }),
};

const deleteUserAccountSchema = {
  params: Joi.object({
    id: objectIdSchema,
  }),
};

module.exports = {
  updateProfileSchema,
  requestEmailChangeSchema,
  confirmEmailChangeSchema,
  changePasswordSchema,
  userIdSchema,
  userProfileQuerySchema,
  updateUserRoleSchema,
  deleteUserAccountSchema,
};
