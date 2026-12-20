const { Router } = require("express");
const auth = require("../middlewares/auth");
const commentController = require("../controllers/commentController");
const validate = require("../middlewares/validate");
const commentSchema = require("../schemas/commentSchemas");

const router = Router();

/**
 * @swagger
 * /api/v1/comments/delete-user-comment/{commentId}:
 *   delete:
 *     tags:
 *       - Comments
 *     summary: Delete any comment as an admin
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a888
 *     responses:
 *       200:
 *         description: Comment deleted successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: comment deleted successfully
 *               comment:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a777
 *                 publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                 post: 66a1f0d8a2c6d5d8f1e9a333
 *                 text: A comment for this example.
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 editedAt: null
 *                 deletedAt: 2026-08-01T10:10:00.000Z
 *                 __v: 0
 *       400:
 *         description: Invalid comment id.
 *         content:
 *           application/json:
 *             examples:
 *               invalidCommentId:
 *                 summary: Comment id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *       403:
 *         $ref: '#/components/responses/AdminRequired'
 *       404:
 *         description: Comment not found
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no comment found with this id
 *       401:
 *         description: Missing or invalid token
 *         content:
 *           application/json:
 *             examples:
 *               missingToken:
 *                 summary: Bearer token is missing
 *                 value:
 *                   status: fail
 *                   message: missed token. please login
 *               invalidToken:
 *                 summary: Bearer token is invalid
 *                 value:
 *                   status: fail
 *                   message: jwt malformed
 *               expiredToken:
 *                 summary: Session token expired
 *                 value:
 *                   status: fail
 *                   message: jwt expired
 *               unavailableAccount:
 *                 summary: Account no longer exists or is deleted
 *                 value:
 *                   status: fail
 *                   message: user is no longer exists
 *               loggedOutSession:
 *                 summary: Session ended by logout
 *                 value:
 *                   status: fail
 *                   message: login and try again
 */

router.delete(
  "/delete-user-comment/:commentId",
  auth.protect,
  auth.restrictTo("ADMIN"),
  validate(commentSchema.deleteUserCommentSchema),
  commentController.deleteUserComment,
);

module.exports = router;
