const Joi = require("joi");
const { objectIdSchema } = require("./common");

const postLikeSchema = {
  params: Joi.object({
    id: objectIdSchema,
  }),
};

module.exports = {
  postLikeSchema,
};
