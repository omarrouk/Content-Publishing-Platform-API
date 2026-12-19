const swaggerJSDoc = require("swagger-jsdoc");

const errorExample = (status, message) => ({ status, message });
const jsonError = (description, status, message) => ({
  description,
  content: { "application/json": { example: errorExample(status, message) } },
});
const invalidRequestExamples = {
  invalidJson: {
    summary: "Malformed JSON body",
    value: errorExample("fail", "Invalid JSON body."),
  },
  invalidRequestSize: {
    summary: "Request body length does not match its declared size",
    value: errorExample("fail", "Invalid request body size."),
  },
  interruptedRequest: {
    summary: "Request was interrupted while reading the JSON body",
    value: errorExample("fail", "Request body was interrupted."),
  },
};
const unsupportedJson = {
  description: "Unsupported JSON charset or content encoding.",
  content: {
    "application/json": {
      examples: {
        charset: { value: errorExample("fail", "Unsupported JSON charset.") },
        encoding: { value: errorExample("fail", "Unsupported JSON content encoding.") },
      },
    },
  },
};

const options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "Content Publishing Platform API",
      version: "1.0.0",
      description:
        "Swagger documentation for the Content Publishing Platform API.",
    },
    servers: [
      { url: "http://localhost:3000", description: "Development" },
    ],
    components: {
      responses: {
        JsonBodyTooLarge: jsonError("The JSON body exceeds the request size limit.", "fail", "JSON body is too large."),
        UnsupportedJson: unsupportedJson,
        AdminRequired: jsonError("Administrator role required.", "fail", "not allowed to complete this function"),
        UnexpectedServerError: jsonError("An unexpected server error occurred.", "error", "Something went wrong!"),
      },
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
        },
      },
    },
    security: [],
  },
  apis: ["./src/routes/*.js"],
};

const swaggerSpec = swaggerJSDoc(options);

// The JSON parser runs before the routers, regardless of the operation's content type.
for (const [path, operations] of Object.entries(swaggerSpec.paths)) {
  if (!path.startsWith("/api/v1/")) continue;
  for (const operation of Object.values(operations)) {
    if (!operation.responses) continue;
    const responses = operation.responses;
    const badRequest = responses[400] ??= { description: "Bad request." };
    badRequest.description = `${badRequest.description.replace(/\.$/, "")} or a JSON body parsing error.`;
    const content = badRequest.content ??= {};
    const json = content["application/json"] ??= {};
    const examples = json.examples ??= {};
    if (json.example) {
      examples.requestValidation = { value: json.example };
      delete json.example;
    }
    Object.assign(examples, invalidRequestExamples);
    responses[413] ??= { $ref: "#/components/responses/JsonBodyTooLarge" };
    responses[415] ??= { $ref: "#/components/responses/UnsupportedJson" };
    responses[500] ??= { $ref: "#/components/responses/UnexpectedServerError" };
  }
}

module.exports = swaggerSpec;
