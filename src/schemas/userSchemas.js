const Joi = require("joi");
const {
  objectIdSchema,
  passwordSchema,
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

const currentPasswordSchema = stringFieldSchema("Current password", {
  min: 8,
  max: 72,
  required: true,
});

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
  updateUserRoleSchema,
  deleteUserAccountSchema,
};
