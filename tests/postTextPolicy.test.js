const assert = require("node:assert/strict");
const test = require("node:test");
const Post = require("../src/models/postModel");
const { createPostSchema, editPostSchema } = require("../src/schemas/postSchemas");
const tooLong = "Post text must not exceed 5000 characters";

const publisher = "66a1f0d8a2c6d5d8f1e9a111";

test("post creation, editing and model use the same trimmed UTF-16 limit", () => {
  for (const [character, count] of [["a", 5000], ["ح", 5000], ["😀", 2500]]) {
    const atLimit = character.repeat(count);
    const overLimit = `${atLimit}${character}`;
    for (const schema of [createPostSchema, editPostSchema.body]) {
      assert.deepEqual(schema.validate({ text: `  ${atLimit}  ` }).value, { text: atLimit });
      assert.equal(schema.validate({ text: overLimit }).error.message, tooLong);
      assert.equal(schema.validate({ text: " \t " }).error.message, "Post text is required");
    }
    const accepted = new Post({ publisher, text: ` ${atLimit} ` });
    assert.ifError(accepted.validateSync());
    assert.equal(accepted.text, atLimit);
    const rejected = new Post({ publisher, text: overLimit });
    assert.equal(rejected.validateSync().errors.text.message, tooLong);
  }
  const accented = "ب\u0650".repeat(2500);
  assert.equal(createPostSchema.validate({ text: accented }).value.text, accented);
  assert.equal(createPostSchema.validate({ text: accented + "ب" }).error.message, tooLong);
});
