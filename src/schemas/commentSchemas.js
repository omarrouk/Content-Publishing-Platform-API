const Joi = require("joi");
const { objectIdSchema, stringFieldSchema, requiredBody } = require("./common");

const listCommentsSchema = {
  params: Joi.object({ id: objectIdSchema }),
  query: Joi.object({
    limit: Joi.number().integer().min(1).max(100).default(10).messages({
      "number.base": "Limit must be a number",
      "number.integer": "Limit must be an integer",
      "number.min": "Limit must be at least 1",
      "number.max": "Limit must be at most 100",
    }),
    cursor: Joi.string().custom((value, helpers) => {
      const parts = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)_([a-f0-9]{24})$/.exec(value);
      if (!parts) return helpers.error("any.invalid");
      const [, time, id] = parts;
      const createdAt = new Date(time);
      if (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== time) {
        return helpers.error("any.invalid");
      }
      return { createdAt, id };
    }).messages({
      "string.base": "Provide a valid cursor",
      "string.empty": "Provide a valid cursor",
      "any.invalid": "Provide a valid cursor",
    }),
  }),
};

const addCommentSchema = {
  params: Joi.object({
    id: objectIdSchema,
  }),
  body: requiredBody({
    text: stringFieldSchema("Comment text", {
      min: 1,
      max: 1000,
      required: true,
    }),
  }),
};

const editCommentSchema = {
  params: Joi.object({
    postId: objectIdSchema,
    commentId: objectIdSchema,
  }),
  body: Joi.object({
    text: stringFieldSchema("Comment text", {
      min: 1,
      max: 1000,
      required: true,
    }),
  }),
};

const deleteCommentSchema = {
  params: Joi.object({
    postId: objectIdSchema,
    commentId: objectIdSchema,
  }),
};

const deleteUserCommentSchema = {
  params: Joi.object({
    commentId: objectIdSchema,
  }),
};

module.exports = {
  listCommentsSchema,
  addCommentSchema,
  editCommentSchema,
  deleteCommentSchema,
  deleteUserCommentSchema,
};
