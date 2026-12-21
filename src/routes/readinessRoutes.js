const { Router } = require("express");
const { databaseWritable } = require("../utils/databaseReadiness");

const router = Router();

/**
 * @swagger
 * /ready:
 *   get:
 *     tags: [Health]
 *     summary: Check MongoDB readiness
 *     description: >-
 *       Checks that the configured database connection reaches an endpoint reporting primary write
 *       availability within the probe deadline. It performs no write and does not check email or
 *       other dependencies. The separate /health endpoint only checks whether HTTP is responding.
 *     responses:
 *       200:
 *         description: The readiness check passed.
 *         headers:
 *           Cache-Control:
 *             schema: { type: string, example: no-store }
 *         content:
 *           application/json:
 *             example: { status: success, message: Database is ready. }
 *       503:
 *         description: MongoDB is not ready or the probe did not finish in time.
 *         headers:
 *           Cache-Control:
 *             schema: { type: string, example: no-store }
 *         content:
 *           application/json:
 *             example: { status: error, message: Database is not ready. }
 */
router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (await databaseWritable()) {
    return res.status(200).json({ status: "success", message: "Database is ready." });
  }
  return res.status(503).json({ status: "error", message: "Database is not ready." });
});

module.exports = router;
