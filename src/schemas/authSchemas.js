const Joi = require("joi");
const {
  passwordSchema,
  emailSchema,
  stringFieldSchema,
  usernameSchema,
  requiredBody,
} = require("./common");

const signupSchema = requiredBody({
  username: usernameSchema.required(),
  email: emailSchema,
  password: passwordSchema,
  firstName: stringFieldSchema("First name", {
    min: 3,
    max: 50,
    required: true,
  }),
  lastName: stringFieldSchema("Last name", { min: 3, max: 50, required: true }),
});

const loginSchema = requiredBody({
  email: emailSchema,
  password: passwordSchema,
});

const forgotPasswordSchema = Joi.object({
  email: emailSchema,
});

const resetPasswordSchema = requiredBody({
  newPassword: passwordSchema,
  // Validate the field while preserving the exact value used for lookup.
  resetToken: stringFieldSchema("Reset token", { required: true }).raw(),
});

module.exports = {
  signupSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
