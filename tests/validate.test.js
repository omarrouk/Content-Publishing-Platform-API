const test = require("node:test");
const assert = require("node:assert/strict");
const Joi = require("joi");
const express = require("express");
const validate = require("../src/middlewares/validate");
const { signupSchema, loginSchema } = require("../src/schemas/authSchemas");
const { addCommentSchema } = require("../src/schemas/commentSchemas");
const { updateProfileSchema } = require("../src/schemas/userSchemas");
const { createPostSchema, getPostsQuerySchema } = require("../src/schemas/postSchemas");

for (const [operation, schema] of [
  ["signup", signupSchema],
  ["login", loginSchema],
  ["create post", createPostSchema],
  ["add comment", addCommentSchema],
]) {
  test(`${operation}: a missing body fails validation with HTTP 400`, () => {
    const req = {
      method: "POST",
      ...(operation === "add comment" ? { params: { id: "66a1f0d8a2c6d5d8f1e9a111" } } : {}),
    };
    let error;
    validate(schema)(req, {}, (err) => { error = err; });
    assert.equal(error?.statusCode, 400);
    assert.equal(error.message, "Request body is required");
  });
}

function createReq(body = {}, method = "PATCH") {
  return {
    body,
    params: {},
    query: {},
    method,
  };
}

function createRes() {
  return {};
}

test("validate middleware accepts valid signup payload", (t) => {
  const req = createReq(
    {
      username: "jane",
      email: "jane@example.com",
      password: "password123",
      firstName: "Jane",
      lastName: "Doe",
    },
    "POST",
  );
  const res = createRes();
  let nextCalled = false;

  validate(signupSchema)(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.body, {
    username: "jane",
    email: "jane@example.com",
    password: "password123",
    firstName: "Jane",
    lastName: "Doe",
  });
});

test("validate middleware rejects invalid signup payload", (t) => {
  const req = createReq(
    {
      username: "j",
      email: "not-an-email",
      password: "short",
    },
    "POST",
  );
  const res = createRes();
  let error;

  validate(signupSchema)(req, res, (err) => {
    error = err;
  });

  assert.ok(error);
  assert.equal(error.statusCode, 400);
});

test("validate middleware aggregates errors from multiple request parts", () => {
  const schema = {
    body: Joi.object({
      username: Joi.string().min(3).required(),
    }),
    params: Joi.object({
      id: Joi.string().hex().length(24).required(),
    }),
  };

  const req = {
    body: {},
    params: { id: "invalid" },
    query: {},
  };
  const res = createRes();
  let error;

  validate(schema)(req, res, (err) => {
    error = err;
  });

  assert.ok(error);
  assert.match(error.message, /username/i);
  assert.match(error.message, /id/i);
});

test("email validation returns a friendly message", () => {
  const req = createReq(
    {
      username: "jane",
      email: "not-an-email",
      password: "password123",
      firstName: "Jane",
      lastName: "Doe",
    },
    "POST",
  );
  const res = createRes();
  let error;

  validate(signupSchema)(req, res, (err) => {
    error = err;
  });

  assert.ok(error);
  assert.match(error.message, /email is not valid/i);
});

test("profile update accepts an empty body when a file is present", () => {
  const req = createReq({});
  req.file = { fieldname: "profilePhoto" };
  const res = createRes();
  let nextCalled = false;

  validate(updateProfileSchema)(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.deepEqual(req.body, {});
});

test("query-only GET routes allow an empty body", () => {
  const schema = {
    query: Joi.object({
      page: Joi.number().integer().min(1),
    }),
  };

  const req = createReq({}, "GET");
  const res = createRes();
  let nextCalled = false;

  validate(schema)(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
});

test("query validation retains converted values without replacing Express query", () => {
  const req = Object.create(express().request);
  req.method = "GET";
  req.url = "/?page=2&limit=5&newestFirst=false";

  let calls = 0;
  validate({ query: getPostsQuerySchema })(req, {}, (error) => {
    assert.ifError(error);
    calls++;
  });

  assert.equal(calls, 1);
  assert.deepEqual(
    { ...req.validatedQuery },
    { page: 2, limit: 5, newestFirst: false },
  );
  assert.equal(req.query.newestFirst, "false");
});

test("an invalid Express query still produces a validation error", () => {
  const req = Object.create(express().request);
  req.method = "GET";
  req.url = "/?newestFirst=invalid";

  let error;
  validate({ query: getPostsQuerySchema })(req, {}, (err) => {
    error = err;
  });

  assert.equal(error?.statusCode, 400);
  assert.equal(error.message, "Newest First must be a boolean");
  assert.equal(req.validatedQuery, undefined);
});
