const fs = require("node:fs");
const path = require("node:path");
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
const uploadErrorMessages = {
  invalidImage: "Invalid image or image exceeds the supported limits.",
  tooManyImages: "Too many images in this upload.",
  imageFilenameTooLong: "Image filename is too long.",
  uploadFieldCount: "Too many text fields in this upload.",
  uploadFieldKey: "Upload field name is too long.",
  uploadFieldValue: "Upload text field is too large.",
  uploadPartCount: "Too many multipart sections in this upload.",
  uploadMissingFieldName: "Upload field name is required.",
};
const uploadErrorExamples = Object.fromEntries(
  Object.entries(uploadErrorMessages).map(([key, message]) => [key, { value: errorExample("fail", message) }]),
);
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

const routesDir = path.resolve(__dirname, "../src/routes").split(path.sep).join("/");

const options = {
  failOnErrors: true,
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
  apis: [`${routesDir}/*.js`],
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
    if (operation.requestBody?.content?.["multipart/form-data"]) {
      Object.assign(examples, uploadErrorExamples);
      responses[413] ??= {
        description: "The multipart envelope or JSON body exceeds its request size limit.",
        content: {
          "application/json": {
            examples: {
              multipartTooLarge: { value: errorExample("fail", "Multipart request is too large.") },
              jsonTooLarge: { value: errorExample("fail", "JSON body is too large.") },
            },
          },
        },
      };
    }
    responses[413] ??= { $ref: "#/components/responses/JsonBodyTooLarge" };
    responses[415] ??= { $ref: "#/components/responses/UnsupportedJson" };
    responses[500] ??= { $ref: "#/components/responses/UnexpectedServerError" };
  }
}

const outputDir = path.resolve(__dirname, "../generated");
const target = path.join(outputDir, "openapi.json");
const temporary = path.join(outputDir, `.openapi-${process.pid}.json`);
fs.mkdirSync(outputDir, { recursive: true });
try {
  fs.writeFileSync(temporary, `${JSON.stringify(swaggerSpec, null, 2)}\n`);
  fs.renameSync(temporary, target);
} finally {
  fs.rmSync(temporary, { force: true });
}
console.log("Built generated/openapi.json");
