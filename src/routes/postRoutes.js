const { Router } = require("express");
const auth = require("../middlewares/auth");
const multer = require("../middlewares/multer");
const postController = require("../controllers/postController");
const validate = require("../middlewares/validate");
const postSchema = require("../schemas/postSchemas");
const likeSchema = require("../schemas/likeSchemas");
const commentSchema = require("../schemas/commentSchemas");

const router = Router();

/**
 * @swagger
 * /api/v1/posts:
 *   get:
 *     tags:
 *       - Posts
 *     summary: Get posts from random users
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *           example: 1
 *       - in: query
 *         name: limit
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 10
 *           example: 10
 *       - in: query
 *         name: newestFirst
 *         required: false
 *         description: >-
 *           When true, sorts newest first by creation time, then by descending post ID for ties.
 *           When false, shuffles the results within the selected page.
 *         schema:
 *           type: boolean
 *           default: false
 *           example: true
 *     responses:
 *       200:
 *         description: Posts fetched successfully. Posts by deleted accounts are excluded before pagination. Each post includes its active like count.
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: posts fetched successfully
 *               length: 1
 *               posts:
 *                 - _id: 66a1f0d8a2c6d5d8f1e9a333
 *                   publisher:
 *                     _id: 66a1f0d8a2c6d5d8f1e9a111
 *                     username: johndoe
 *                     firstName: John
 *                     lastName: Doe
 *                   text: Hello world
 *                   photos:
 *                     - uploads/photo1.jpg
 *                   createdAt: 2026-08-01T10:00:00.000Z
 *                   editedAt: null
 *                   deletedAt: null
 *                   likeCount: 0
 *       400:
 *         description: Invalid pagination query. Multiple validation messages are separated by commas.
 *         content:
 *           application/json:
 *             examples:
 *               invalidPage:
 *                 summary: Page is invalid
 *                 value:
 *                   status: fail
 *                   message: Page must be a number
 *               nonIntegerPage:
 *                 value:
 *                   status: fail
 *                   message: Page must be an integer
 *               pageTooSmall:
 *                 value:
 *                   status: fail
 *                   message: Page must be at least 1
 *               invalidLimit:
 *                 summary: Limit is invalid
 *                 value:
 *                   status: fail
 *                   message: Limit must be a number
 *               nonIntegerLimit:
 *                 value:
 *                   status: fail
 *                   message: Limit must be an integer
 *               limitTooSmall:
 *                 value:
 *                   status: fail
 *                   message: Limit must be at least 1
 *               limitTooLarge:
 *                 value:
 *                   status: fail
 *                   message: Limit must be at most 100
 *               invalidNewestFirst:
 *                 summary: The sort option is not a boolean
 *                 value:
 *                   status: fail
 *                   message: Newest First must be a boolean
 */
router.get(
  "/",
  validate({ query: postSchema.getPostsQuerySchema }),
  postController.getRandomUsersPosts,
);

router.use(auth.protect);

/**
 * @swagger
 * /api/v1/posts:
 *   post:
 *     tags:
 *       - Posts
 *     summary: Create a new post
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       description: The complete multipart request, including fields and framing, may be up to 29 MiB.
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - text
 *             properties:
 *               text:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 5000
 *                 description: Nonblank text, at most 5000 UTF-16 code units after trimming outer whitespace. A simple emoji such as 😀 counts as two.
 *                 example: This is my first post in the platform.
 *               photos:
 *                 type: array
 *                 maxItems: 4
 *                 description: >-
 *                   Up to four optional JPEG/JPG, PNG, or WebP images. Input and saved image are limited to
 *                   5 MiB each, with at most 20 MiB of image input per post. Each image is limited to 8192
 *                   pixels on either axis and 16 million pixels total. Saved images are still images without source metadata.
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       201:
 *         description: Post created successfully
 *         content:
 *           application/json:
 *             examples:
 *               withPhoto:
 *                 summary: Post created with a photo
 *                 value:
 *                   status: success
 *                   message: post created successfully
 *                   post:
 *                     _id: 66a1f0d8a2c6d5d8f1e9a333
 *                     publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                     text: Hello world
 *                     photos:
 *                       - uploads/photo1.jpg
 *                     createdAt: 2026-08-01T10:00:00.000Z
 *                     editedAt: null
 *                     deletedAt: null
 *                     __v: 0
 *               withoutPhotos:
 *                 summary: Post created without photos
 *                 value:
 *                   status: success
 *                   message: post created successfully
 *                   post:
 *                     _id: 66a1f0d8a2c6d5d8f1e9a333
 *                     publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                     text: Hello world
 *                     photos: []
 *                     createdAt: 2026-08-01T10:00:00.000Z
 *                     editedAt: null
 *                     deletedAt: null
 *                     __v: 0
 *       400:
 *         description: Missing or invalid post text, or invalid image upload.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: ["status", "message"]
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: ["fail"]
 *                 message:
 *                   type: string
 *             examples:
 *               missingText:
 *                 summary: Text is missing
 *                 value:
 *                   status: fail
 *                   message: Post text is required
 *               blankText:
 *                 summary: Text is empty or contains only whitespace
 *                 value:
 *                   status: fail
 *                   message: Post text is required
 *               textTooLong:
 *                 summary: Trimmed text exceeds 5000 UTF-16 code units
 *                 value:
 *                   status: fail
 *                   message: Post text must not exceed 5000 characters
 *               unsupportedImageFormat:
 *                 summary: Unsupported image format
 *                 value:
 *                   status: fail
 *                   message: Only images (jpeg, jpg, png, webp) are allowed!
 *               unexpectedUploadField:
 *                 summary: The request used an unexpected upload field
 *                 value:
 *                   status: fail
 *                   message: Unexpected upload field. Please check the field name.
 *               fileTooLarge:
 *                 summary: An uploaded or re-encoded image exceeds 5 MiB
 *                 value:
 *                   status: fail
 *                   message: File is too large.
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               nonStringText:
 *                 summary: Post text is not a string
 *                 value:
 *                   status: fail
 *                   message: Post text must be a string
 *       401:
 *         description: Missing, invalid, or expired token, unavailable account, or logged-out session.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [status, message]
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [fail]
 *                 message:
 *                   type: string
 *             examples:
 *               missingToken:
 *                 summary: Bearer token is missing
 *                 value:
 *                   status: fail
 *                   message: missed token. please login
 *               invalidToken:
 *                 summary: Bearer token is malformed
 *                 value:
 *                   status: fail
 *                   message: jwt malformed
 *               wrongSignature:
 *                 summary: Bearer token signature is invalid
 *                 value:
 *                   status: fail
 *                   message: invalid signature
 *               expiredToken:
 *                 summary: Bearer token has expired
 *                 value:
 *                   status: fail
 *                   message: jwt expired
 *               accountUnavailable:
 *                 summary: The authenticated account no longer exists or was deleted
 *                 value:
 *                   status: fail
 *                   message: user is no longer exists
 *               loggedOut:
 *                 summary: Session was logged out
 *                 value:
 *                   status: fail
 *                   message: login and try again
 *       500:
 *         description: An unexpected server error occurred.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [status, message]
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [error]
 *                 message:
 *                   type: string
 *             examples:
 *               genericServerError:
 *                 summary: An unexpected server error occurred
 *                 value:
 *                   status: error
 *                   message: Something went wrong!
 */
router.post(
  "/",
  multer.uploadPostPhotos,
  validate(postSchema.createPostSchema),
  postController.createPost,
);

/**
 * @swagger
 * /api/v1/posts/followings-posts:
 *   get:
 *     tags:
 *       - Posts
 *     summary: Get posts from followed users
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         schema:
 *           type: integer
 *           example: 1
 *       - in: query
 *         name: limit
 *         required: false
 *         schema:
 *           type: integer
 *           example: 10
 *       - in: query
 *         name: newestFirst
 *         required: false
 *         description: Sort newest first by default. Set to false for oldest first.
 *         schema:
 *           type: boolean
 *           default: true
 *           example: true
 *     responses:
 *       200:
 *         description: Followings posts fetched successfully. Posts by deleted accounts are excluded before pagination. Each post includes its active like count.
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: followings posts fetched successfully
 *               posts:
 *                 - _id: 66a1f0d8a2c6d5d8f1e9a333
 *                   publisher:
 *                     _id: 66a1f0d8a2c6d5d8f1e9a111
 *                     username: johndoe
 *                     firstName: John
 *                     lastName: Doe
 *                   text: Hello world
 *                   photos:
 *                     - uploads/photo1.jpg
 *                   createdAt: 2026-08-01T10:00:00.000Z
 *                   editedAt: null
 *                   deletedAt: null
 *                   likeCount: 0
 *       400:
 *         description: Invalid pagination query
 *         content:
 *           application/json:
 *             examples:
 *               invalidPage:
 *                 summary: Page is invalid
 *                 value:
 *                   status: fail
 *                   message: Page must be a number
 *               invalidLimit:
 *                 summary: Limit is invalid
 *                 value:
 *                   status: fail
 *                   message: Limit must be a number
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
 */
router.get(
  "/followings-posts",
  validate({ query: postSchema.getPostsQuerySchema }),
  postController.getMyFollowingsPosts,
);

/**
 * @swagger
 * /api/v1/posts/delete-user-post/{postId}:
 *   delete:
 *     tags:
 *       - Posts
 *     summary: Delete any user's post as an admin
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: postId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a666
 *     responses:
 *       200:
 *         description: Post deleted successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: post deleted successfully
 *               post:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a333
 *                 publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                 text: A post for this example.
 *                 photos:
 *                   - uploads/photo1.jpg
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 editedAt: null
 *                 deletedAt: 2026-08-01T10:10:00.000Z
 *                 __v: 0
 *       400:
 *         description: Missing post id.
 *         content:
 *           application/json:
 *             examples:
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *       403:
 *         $ref: '#/components/responses/AdminRequired'
 *       404:
 *         description: Post not found
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no post found with this id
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
  "/delete-user-post/:postId",
  auth.restrictTo("ADMIN"),
  validate(postSchema.deleteUserPostSchema),
  postController.deleteUserPost,
);

/**
 * @swagger
 * /api/v1/posts/{id}:
 *   patch:
 *     tags:
 *       - Posts
 *     summary: Update the authenticated user's post
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a444
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - text
 *             properties:
 *               text:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 5000
 *                 description: Nonblank replacement text, at most 5000 UTF-16 code units after trimming outer whitespace. A simple emoji such as 😀 counts as two.
 *                 example: Updated text for my post.
 *     responses:
 *       200:
 *         description: Post edited successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: edits are applied successfully
 *               post:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a333
 *                 publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                 text: Hello world
 *                 photos:
 *                   - uploads/photo1.jpg
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 editedAt: null
 *                 deletedAt: null
 *       400:
 *         description: Missing or invalid post text.
 *         content:
 *           application/json:
 *             examples:
 *               missingText:
 *                 summary: Post text field is missing
 *                 value:
 *                   status: fail
 *                   message: Post text is required
 *               blankText:
 *                 summary: Post text is blank
 *                 value:
 *                   status: fail
 *                   message: Post text is required
 *               textTooLong:
 *                 summary: Trimmed text exceeds 5000 UTF-16 code units
 *                 value:
 *                   status: fail
 *                   message: Post text must not exceed 5000 characters
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: provide the updated post text
 *       404:
 *         description: Post not found for the authenticated user
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: this user does not have a post with this id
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
 *   delete:
 *     tags:
 *       - Posts
 *     summary: Delete the authenticated user's post
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a444
 *     responses:
 *       200:
 *         description: Post deleted successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: post deleted successfully
 *               post:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a333
 *                 publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                 text: A post for this example.
 *                 photos:
 *                   - uploads/photo1.jpg
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 editedAt: null
 *                 deletedAt: 2026-08-01T10:10:00.000Z
 *                 __v: 0
 *       400:
 *         description: Missing post id.
 *         content:
 *           application/json:
 *             examples:
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *       404:
 *         description: Post not found for the authenticated user
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: this user does not have a post with this id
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
router
  .route("/:id")
  .patch(validate(postSchema.editPostSchema), postController.editMyPost)
  .delete(validate(postSchema.deletePostSchema), postController.deleteMyPost);

/**
 * @swagger
 * /api/v1/posts/{id}/like:
 *   get:
 *     tags: [Posts]
 *     summary: Read your own like state on a post
 *     description: Does not return the total or the identities of other people who liked the post.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, example: '66a1f0d8a2c6d5d8f1e9a444' }
 *     responses:
 *       200:
 *         description: Whether the signed-in account likes the post.
 *         headers:
 *           Cache-Control:
 *             schema: { type: string, example: 'private, no-store' }
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [status, message, liked]
 *               properties:
 *                 status: { type: string, example: success }
 *                 message: { type: string, example: like status fetched successfully }
 *                 liked: { type: boolean, example: false }
 *       400:
 *         description: Invalid post ID.
 *         content:
 *           application/json:
 *             example: { status: fail, message: Provide a valid id }
 *       401:
 *         description: Missing or invalid session.
 *         content:
 *           application/json:
 *             examples:
 *               missingToken:
 *                 value: { status: fail, message: missed token. please login }
 *               invalidToken:
 *                 value: { status: fail, message: jwt malformed }
 *       404:
 *         description: Post not found, deleted, or from an unavailable account.
 *         content:
 *           application/json:
 *             example: { status: fail, message: no post found with this id }
 *       500:
 *         $ref: '#/components/responses/UnexpectedServerError'
 *   put:
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 *     summary: Keep a post liked by the current user
 *     description: Sets the current user's like state to liked. Repeating this request keeps the existing like instead of toggling it. No request body is needed.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         example: 66a1f0d8a2c6d5d8f1e9a444
 *     responses:
 *       200:
 *         description: The current user likes the post.
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: post liked successfully
 *               like:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a555
 *                 user: 66a1f0d8a2c6d5d8f1e9a111
 *                 post: 66a1f0d8a2c6d5d8f1e9a444
 *                 __v: 0
 *       400:
 *         description: Invalid post ID.
 *         content:
 *           application/json:
 *             example: { status: fail, message: Provide a valid id }
 *       401:
 *         description: A currently authenticated account is required.
 *         content:
 *           application/json:
 *             examples:
 *               missingToken:
 *                 value: { status: fail, message: missed token. please login }
 *               invalidToken:
 *                 value: { status: fail, message: jwt malformed }
 *               expiredToken:
 *                 value: { status: fail, message: jwt expired }
 *               unavailableAccount:
 *                 value: { status: fail, message: user is no longer exists }
 *               loggedOutSession:
 *                 value: { status: fail, message: login and try again }
 *       404:
 *         description: Post not found, deleted, or from an unavailable account.
 *         content:
 *           application/json:
 *             example: { status: fail, message: no post found with this id }
 *   delete:
 *     tags: [Posts]
 *     security:
 *       - bearerAuth: []
 *     summary: Keep a post unliked by the current user
 *     description: Removes only the current user's like. Repeating this request still succeeds, with like set to null. No request body is needed.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *         example: 66a1f0d8a2c6d5d8f1e9a444
 *     responses:
 *       200:
 *         description: The current user does not like the post.
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: like removed successfully
 *               like: null
 *       400:
 *         description: Invalid post ID.
 *         content:
 *           application/json:
 *             example: { status: fail, message: Provide a valid id }
 *       401:
 *         description: A currently authenticated account is required.
 *         content:
 *           application/json:
 *             examples:
 *               missingToken:
 *                 value: { status: fail, message: missed token. please login }
 *               invalidToken:
 *                 value: { status: fail, message: jwt malformed }
 *               expiredToken:
 *                 value: { status: fail, message: jwt expired }
 *               unavailableAccount:
 *                 value: { status: fail, message: user is no longer exists }
 *               loggedOutSession:
 *                 value: { status: fail, message: login and try again }
 *       404:
 *         description: Post not found, deleted, or from an unavailable account.
 *         content:
 *           application/json:
 *             example: { status: fail, message: no post found with this id }
 */
router
  .route("/:id/like")
  .get(validate(likeSchema.postLikeSchema), postController.getOwnLike)
  .put(validate(likeSchema.postLikeSchema), postController.setLike)
  .delete(validate(likeSchema.postLikeSchema), postController.removeLike);

/**
 * @swagger
 * /api/v1/posts/{id}/comments:
 *   get:
 *     tags: [Posts]
 *     summary: List a post's comments (sign-in required)
 *     description: >-
 *       Shows active comments from active accounts, newest first. Comments with the same creation
 *       time are ordered by descending comment ID. Pass nextCursor unchanged to read another page.
 *       An active post without visible comments returns an empty list. Pages are not a snapshot.
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, example: '66a1f0d8a2c6d5d8f1e9a444' }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, default: 10, minimum: 1, maximum: 100 }
 *       - in: query
 *         name: cursor
 *         description: The nextCursor value from the previous page of this post's comments. Omit on the first page.
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: The requested page of visible comments. A null nextCursor means there is no next page.
 *         headers:
 *           Cache-Control:
 *             schema: { type: string, example: no-store }
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [status, message, length, comments, nextCursor]
 *               properties:
 *                 status: { type: string, example: success }
 *                 message: { type: string, example: comments fetched successfully }
 *                 length: { type: integer, minimum: 0, maximum: 100, description: Number of comments in this page. }
 *                 comments:
 *                   type: array
 *                   items:
 *                     type: object
 *                     required: [_id, text, createdAt, editedAt, publisher]
 *                     properties:
 *                       _id: { type: string, example: '66a1f0d8a2c6d5d8f1e9a555' }
 *                       text: { type: string, example: Nice post! }
 *                       createdAt: { type: string, format: date-time, example: '2026-08-01T10:00:00.000Z' }
 *                       editedAt: { type: string, format: date-time, nullable: true }
 *                       publisher:
 *                         type: object
 *                         properties:
 *                           _id: { type: string, example: '66a1f0d8a2c6d5d8f1e9a111' }
 *                           username: { type: string, example: johnsmith }
 *                           firstName: { type: string, example: John }
 *                           lastName: { type: string, example: Smith }
 *                 nextCursor: { type: string, nullable: true, example: null }
 *             example:
 *               status: success
 *               message: comments fetched successfully
 *               length: 1
 *               comments:
 *                 - _id: '66a1f0d8a2c6d5d8f1e9a555'
 *                   text: Nice post!
 *                   createdAt: '2026-08-01T10:00:00.000Z'
 *                   editedAt: null
 *                   publisher: { _id: '66a1f0d8a2c6d5d8f1e9a111', username: johnsmith, firstName: John, lastName: Smith }
 *               nextCursor: null
 *       400:
 *         description: Invalid post ID, cursor or limit.
 *         content:
 *           application/json:
 *             examples:
 *               invalidId:
 *                 value: { status: fail, message: Provide a valid id }
 *               invalidCursor:
 *                 value: { status: fail, message: Provide a valid cursor }
 *               invalidLimit:
 *                 value: { status: fail, message: Limit must be at most 100 }
 *       401:
 *         description: Missing or invalid session.
 *         content:
 *           application/json:
 *             examples:
 *               missingToken:
 *                 value: { status: fail, message: missed token. please login }
 *               invalidToken:
 *                 value: { status: fail, message: jwt malformed }
 *       404:
 *         description: Post not found, deleted, or from an unavailable account.
 *         content:
 *           application/json:
 *             example: { status: fail, message: no post found with this id }
 *       500:
 *         $ref: '#/components/responses/UnexpectedServerError'
 *   post:
 *     tags:
 *       - Posts
 *     summary: Add a comment to a post
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a444
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - text
 *             properties:
 *               text:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 1000
 *                 example: Nice post, thanks for sharing.
 *     responses:
 *       201:
 *         description: Comment created successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: comment created successfully
 *               comment:
 *                 publisher: 69f06ef08eb799c49065425e
 *                 post: 69f0a47ec8aa4d2f6e132b34
 *                 text: this is comment on post 3
 *                 editedAt: null
 *                 deletedAt: null
 *                 _id: 6a707ba083df9d11dadbc861
 *                 createdAt: 2026-08-03T11:29:36.592Z
 *                 __v: 0
 *       400:
 *         description: Missing or invalid comment text.
 *         content:
 *           application/json:
 *             examples:
 *               missingText:
 *                 summary: Text is missing
 *                 value:
 *                   status: fail
 *                   message: Comment text is required
 *               tooLongText:
 *                 summary: Text is too long
 *                 value:
 *                   status: fail
 *                   message: Comment text must not exceed 1000 characters
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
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
 *       404:
 *         description: Post not found, deleted, or from an unavailable account
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no post found with this id
 */
router
  .route("/:id/comments")
  .get(validate(commentSchema.listCommentsSchema), postController.listComments)
  .post(validate(commentSchema.addCommentSchema), postController.addComment);

/**
 * @swagger
 * /api/v1/posts/{postId}/comments/{commentId}:
 *   patch:
 *     tags:
 *       - Posts
 *     summary: Edit one of the authenticated user's comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: postId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a444
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a777
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - text
 *             properties:
 *               text:
 *                 type: string
 *                 example: Updated comment text.
 *     responses:
 *       200:
 *         description: Comment edited successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: comment edited successfully
 *               comment:
 *                 publisher: 69f06ef08eb799c49065425e
 *                 post: 69f0a47ec8aa4d2f6e132b34
 *                 text: Updated comment text
 *                 editedAt: 2026-08-03T12:00:00.000Z
 *                 deletedAt: null
 *                 _id: 6a707ba083df9d11dadbc861
 *                 createdAt: 2026-08-03T11:29:36.592Z
 *                 __v: 0
 *       400:
 *         description: Missing required ids or text.
 *         content:
 *           application/json:
 *             examples:
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *               invalidCommentId:
 *                 summary: Comment id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *               missingText:
 *                 summary: Comment text field is missing
 *                 value:
 *                   status: fail
 *                   message: Comment text is required
 *               longText:
 *                 summary: Comment text is too long
 *                 value:
 *                   status: fail
 *                   message: Comment text must not exceed 1000 characters
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: provide the updated comment updatedText
 *       404:
 *         description: Comment not found or not owned by the user, or its post or author is unavailable.
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no comment found. check the entered data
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
 *   delete:
 *     tags:
 *       - Posts
 *     summary: Delete one of the authenticated user's comments
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: postId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a444
 *       - in: path
 *         name: commentId
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a777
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
 *         description: Missing required ids.
 *         content:
 *           application/json:
 *             examples:
 *               invalidPostId:
 *                 summary: Post id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *               invalidCommentId:
 *                 summary: Comment id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *       404:
 *         description: Comment not found or not owned by user
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: this user does not have a comment with this id on this post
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
router
  .route("/:postId/comments/:commentId")
  .patch(
    validate(commentSchema.editCommentSchema),
    postController.editMyComment,
  )
  .delete(
    validate(commentSchema.deleteCommentSchema),
    postController.deleteMyComment,
  );

module.exports = router;
