const fs = require("node:fs");
const path = require("node:path");

const artifact = path.resolve(__dirname, "../../generated/openapi.json");
let swaggerSpec;
try {
  swaggerSpec = JSON.parse(fs.readFileSync(artifact, "utf8"));
} catch (error) {
  if (error.code === "ENOENT") {
    throw new Error("Swagger documentation is missing: run npm run build:docs before starting the API.");
  }
  if (error instanceof SyntaxError) {
    throw new Error("Swagger documentation is invalid: regenerate it with npm run build:docs.");
  }
  throw error;
}
if (swaggerSpec?.openapi !== "3.0.3" || !swaggerSpec.info?.title ||
    !swaggerSpec.paths || typeof swaggerSpec.paths !== "object" || Array.isArray(swaggerSpec.paths) ||
    !Object.keys(swaggerSpec.paths).length) {
  throw new Error("Swagger documentation is invalid: regenerate it with npm run build:docs.");
}

module.exports = swaggerSpec;
