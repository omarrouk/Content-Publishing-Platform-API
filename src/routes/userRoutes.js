const { Router } = require("express");
const userController = require("../controllers/userController");
const emailChangeController = require("../controllers/emailChangeController");
const authController = require("../controllers/authcontroller");
const multer = require("../middlewares/multer");
const auth = require("../middlewares/auth");
const validate = require("../middlewares/validate");
const authSchema = require("../schemas/authSchemas");
const userSchema = require("../schemas/userSchemas");
const followSchema = require("../schemas/followSchemas");

const router = Router();

/**
 * @swagger
 * /api/v1/users/signup:
 *   post:
 *     tags:
 *       - Users
 *     summary: Create a new user account
 *     requestBody:
 *       description: The complete multipart request, including fields and framing, may be up to 14 MiB.
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - email
 *               - password
 *               - firstName
 *               - lastName
 *             properties:
 *               username:
 *                 type: string
 *                 description: >-
 *                   Trimmed and converted to lowercase. After trimming, use 1 to 30 characters.
 *                   The stored username allows only English letters, numbers, and underscores.
 *                 example: john_doe
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 description: Maximum 72 UTF-8 bytes. Surrounding spaces are preserved but do not count toward the existing minimum or strength rules.
 *                 example: Str0ngP@ssword!
 *               firstName:
 *                 type: string
 *                 example: John
 *               lastName:
 *                 type: string
 *                 example: Doe
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - username
 *               - email
 *               - password
 *               - firstName
 *               - lastName
 *             properties:
 *               username:
 *                 type: string
 *                 description: >-
 *                   Trimmed and converted to lowercase. After trimming, use 1 to 30 characters.
 *                   The stored username allows only English letters, numbers, and underscores.
 *                 example: john_doe
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 description: Maximum 72 UTF-8 bytes. Surrounding spaces are preserved but do not count toward the existing minimum or strength rules.
 *                 example: Str0ngP@ssword!
 *               firstName:
 *                 type: string
 *                 example: John
 *               lastName:
 *                 type: string
 *                 example: Doe
 *               profilePhoto:
 *                 type: string
 *                 format: binary
 *                 description: >-
 *                   One optional JPEG/JPG, PNG, or WebP. Input and saved image are limited to 5 MiB,
 *                   8192 pixels on either axis, and 16 million pixels total. The saved image is a still image without source metadata.
 *     responses:
 *       200:
 *         description: User created successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: user created successfully
 *               token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 email: john@example.com
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *                 loggedOutAt: null
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: null
 *                 __v: 0
 *       400:
 *         description: Invalid signup fields, duplicate credentials, or invalid image upload.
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
 *               passwordByteLimit:
 *                 summary: Password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Password must not exceed 72 UTF-8 bytes
 *               invalidUsernameCharacters:
 *                 summary: Username uses unsupported characters
 *                 value:
 *                   status: fail
 *                   message: Invalid input data. Username can only contain letters, numbers, and underscores
 *               blankUsername:
 *                 summary: Username is empty after trimming
 *                 value:
 *                   status: fail
 *                   message: Username is required
 *               usernameTooLong:
 *                 summary: Username exceeds 30 characters after trimming
 *                 value:
 *                   status: fail
 *                   message: Username must not exceed 30 characters
 *               invalidUsernameType:
 *                 summary: The JSON username is not a string
 *                 value:
 *                   status: fail
 *                   message: Username must be a string
 *               missingUsername:
 *                 summary: Username is omitted
 *                 value:
 *                   status: fail
 *                   message: Username is required
 *               missingRequiredFields:
 *                 summary: Required signup fields are missing
 *                 value:
 *                   status: fail
 *                   message: Username is required, Email is required, Password is required, First name is required, Last name is required
 *               invalidFieldLength:
 *                 summary: Password is too short
 *                 value:
 *                   status: fail
 *                   message: Password must be at least 8 characters long
 *               duplicateEmail:
 *                 summary: Email already exists
 *                 value:
 *                   status: fail
 *                   message: this email is already used by another user
 *               duplicateUsername:
 *                 summary: Username already exists
 *                 value:
 *                   status: fail
 *                   message: this username is already used by another user
 *               duplicateField:
 *                 summary: A unique field conflicts when the database writes the user
 *                 value:
 *                   status: fail
 *                   message: "Duplicate field value: username: taken_fixture. Please use another value!"
 *               weakPassword:
 *                 summary: The password does not meet the model strength rules
 *                 value:
 *                   status: fail
 *                   message: Invalid input data. Password must be at least 8 characters long and include uppercase letters, lowercase letters, numbers, and symbols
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
 *       500:
 *         description: JWT signing could not be configured or an unexpected server error occurred.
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
 *               tokenConfiguration:
 *                 summary: JWT signing is not configured
 *                 value:
 *                   status: error
 *                   message: JWT secret is not configured
 */
router.post(
  "/signup",
  multer.uploadProfilePhoto,
  validate(authSchema.signupSchema),
  authController.signup,
);

/**
 * @swagger
 * /api/v1/users/login:
 *   post:
 *     tags:
 *       - Users
 *     summary: Login a user
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *               password:
 *                 type: string
 *                 format: password
 *                 description: Enter the exact password, including any surrounding spaces. Maximum 72 UTF-8 bytes.
 *                 example: Str0ngP@ssword!
 *     responses:
 *       200:
 *         description: User logged in successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: user logged in successfully
 *               token: "<session-token>"
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 email: john@example.com
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *                 loggedOutAt: null
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: null
 *                 __v: 0
 *       400:
 *         description: Invalid or missing login fields.
 *         content:
 *           application/json:
 *             examples:
 *               passwordByteLimit:
 *                 summary: Password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Password must not exceed 72 UTF-8 bytes
 *               requestValidation:
 *                 value:
 *                   status: fail
 *                   message: Email is required
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               missingPassword:
 *                 summary: Password is missing
 *                 value:
 *                   status: fail
 *                   message: Password is required
 *               invalidEmail:
 *                 summary: Email format is invalid
 *                 value:
 *                   status: fail
 *                   message: Email is not valid
 *               shortPassword:
 *                 summary: Password is too short
 *                 value:
 *                   status: fail
 *                   message: Password must be at least 8 characters long
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: wrong email or password
 *       500:
 *         description: JWT signing is not configured or an unexpected server error occurred.
 *         content:
 *           application/json:
 *             examples:
 *               unexpectedError:
 *                 value:
 *                   status: error
 *                   message: Something went wrong!
 *               jwtConfiguration:
 *                 value:
 *                   status: error
 *                   message: JWT secret is not configured
 */
router.post("/login", validate(authSchema.loginSchema), authController.login);

/**
 * @swagger
 * /api/v1/users/logout:
 *   post:
 *     tags:
 *       - Users
 *     summary: Logout the authenticated user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Logged out successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: logged out successfully
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 email: john@example.com
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *                 loggedOutAt: 2026-08-01T10:05:00.000Z
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: null
 *                 __v: 0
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
router.post("/logout", auth.protect, authController.logout);

/**
 * @swagger
 * /api/v1/users/{id}:
 *   get:
 *     tags:
 *       - Users
 *     summary: Get a user profile by id
 *     description: >-
 *       Posts are listed newest first by creation time, then by descending post ID when times match.
 *       numOfPosts counts all visible posts on the profile, not just those on the requested page.
 *       A page beyond the last result returns an empty posts array and the same total.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a111
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 10 }
 *     responses:
 *       200:
 *         description: User fetched successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: user account fetched successfully
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *               numOfPosts: 1
 *               posts:
 *                 - _id: 69f0a47ec8aa4d2f6e132b34
 *                   publisher: 66a1f0d8a2c6d5d8f1e9a111
 *                   text: this is text 3
 *                   photos: []
 *                   editedAt: null
 *                   deletedAt: null
 *                   createdAt: 2026-04-28T12:13:50.343Z
 *                   __v: 0
 *       400:
 *         description: Invalid user ID, page or limit.
 *         content:
 *           application/json:
 *             examples:
 *               invalidId:
 *                 value: { status: fail, message: Provide a valid id }
 *               invalidPage:
 *                 value: { status: fail, message: Page must be at least 1 }
 *               invalidLimit:
 *                 value: { status: fail, message: Limit must be at most 100 }
 *               offsetTooLarge:
 *                 value: { status: fail, message: Page is too large }
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no user found with this id
 */
router.get(
  "/:id",
  validate({ params: userSchema.userIdSchema, query: userSchema.userProfileQuerySchema }),
  userController.getUserById,
);

/**
 * @swagger
 * /api/v1/users/forgot-password:
 *   post:
 *     tags:
 *       - Users
 *     summary: Request a password reset token
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 example: john@example.com
 *     responses:
 *       200:
 *         description: Password reset request accepted whether or not the email matches an account
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: If an account exists for this email, password reset instructions will be sent.
 *       400:
 *         description: Missing or invalid email.
 *         content:
 *           application/json:
 *             examples:
 *               missingEmail:
 *                 value:
 *                   status: fail
 *                   message: Email is required
 *               invalidEmail:
 *                 value:
 *                   status: fail
 *                   message: Email is not valid
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: provide user email
 *       500:
 *         description: Password reset request could not be processed
 *         content:
 *           application/json:
 *             example:
 *               status: error
 *               message: Something went wrong!
 */
router.post(
  "/forgot-password",
  validate(authSchema.forgotPasswordSchema),
  authController.forgotMyPassword,
);

/**
 * @swagger
 * /api/v1/users/reset-password:
 *   post:
 *     tags:
 *       - Users
 *     summary: Reset a password with a token
 *     description: >-
 *       Send the reset token in the JSON body. A token supplied only in the request URL is not accepted.
 *       The token can be used for only one successful reset and expires 10 minutes
 *       after the server issues it, not 10 minutes after the email arrives.
 *       The reset must be saved before the token expires.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - resetToken
 *               - newPassword
 *             properties:
 *               resetToken:
 *                 type: string
 *                 description: The one-time token from your password reset email.
 *                 example: PASTE_RESET_TOKEN_HERE
 *               newPassword:
 *                 type: string
 *                 format: password
 *                 description: Maximum 72 UTF-8 bytes. Surrounding spaces are preserved but do not count toward the existing minimum or strength rules.
 *                 example: NewStr0ngP@ssword!
 *     responses:
 *       200:
 *         description: Password reset successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: password resetted successfully
 *       400:
 *         description: Missing or invalid reset data.
 *         content:
 *           application/json:
 *             examples:
 *               passwordByteLimit:
 *                 summary: Password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Password must not exceed 72 UTF-8 bytes
 *               missingBody:
 *                 summary: JSON request body is missing
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               emptyBody:
 *                 summary: JSON body has neither required field
 *                 value:
 *                   status: fail
 *                   message: Password is required, Reset token is required
 *               missingResetToken:
 *                 summary: Reset token is missing
 *                 value:
 *                   status: fail
 *                   message: Reset token is required
 *               invalidResetTokenType:
 *                 summary: Reset token is not a string
 *                 value:
 *                   status: fail
 *                   message: Reset token must be a string
 *               shortPassword:
 *                 summary: New password is too short
 *                 value:
 *                   status: fail
 *                   message: Password must be at least 8 characters long
 *               invalidResetToken:
 *                 summary: Reset token is invalid or no longer usable
 *                 value:
 *                   status: fail
 *                   message: reset token is invalid
 *               expiredResetToken:
 *                 summary: Reset token has expired
 *                 value:
 *                   status: fail
 *                   message: expired password reset token
 *               weakPassword:
 *                 summary: Password fails model strength validation
 *                 value:
 *                   status: fail
 *                   message: Invalid input data. Password must be at least 8 characters long and include uppercase letters, lowercase letters, numbers, and symbols
 *               missingPassword:
 *                 summary: Password field is missing
 *                 value:
 *                   status: fail
 *                   message: Password is required
 */
router.post(
  "/reset-password",
  validate(authSchema.resetPasswordSchema),
  authController.resetMyPassword,
);

router.use(auth.protect);

/**
 * @swagger
 * /api/v1/users/me:
 *   patch:
 *     tags:
 *       - Users
 *     summary: Update the authenticated user's profile
 *     description: Change the account email using the dedicated email change request. Supplying email here rejects the whole update.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       description: The complete multipart request, including fields and framing, may be up to 14 MiB.
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               username:
 *                 type: string
 *                 description: >-
 *                   Trimmed and converted to lowercase. After trimming, use 1 to 30 characters.
 *                   The stored username allows only English letters, numbers, and underscores.
 *                   Omit this field to leave the username unchanged.
 *                 example: john_doe_updated
 *               firstName:
 *                 type: string
 *                 example: Johnny
 *               lastName:
 *                 type: string
 *                 example: Doe
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               username:
 *                 type: string
 *                 description: >-
 *                   Trimmed and converted to lowercase. After trimming, use 1 to 30 characters.
 *                   The stored username allows only English letters, numbers, and underscores.
 *                   Omit this field to leave the username unchanged.
 *                 example: john_doe_updated
 *               firstName:
 *                 type: string
 *                 example: Johnny
 *               lastName:
 *                 type: string
 *                 example: Doe
 *               profilePhoto:
 *                 type: string
 *                 format: binary
 *                 description: >-
 *                   One optional JPEG/JPG, PNG, or WebP. Input and saved image are limited to 5 MiB,
 *                   8192 pixels on either axis, and 16 million pixels total. The saved image is a still image without source metadata.
 *                   On a confirmed replacement, the previous saved image is removed only if no user or post
 *                   still references it. If the update is unconfirmed or cleanup cannot be completed safely,
 *                   the previous file is kept. Omitting the photo does not change it.
 *     responses:
 *       200:
 *         description: Profile updated successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: profile updated successfully
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe_updated
 *                 email: john@example.com
 *                 firstName: Johnny
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *                 loggedOutAt: null
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: null
 *                 __v: 0
 *       400:
 *         description: Invalid or missing profile fields, a duplicate unique field, or invalid image upload.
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
 *               invalidUsernameCharacters:
 *                 summary: Username uses unsupported characters
 *                 value:
 *                   status: fail
 *                   message: Invalid input data. Username can only contain letters, numbers, and underscores
 *               blankUsername:
 *                 summary: Username is empty after trimming
 *                 value:
 *                   status: fail
 *                   message: Username is required
 *               usernameTooLong:
 *                 summary: Username exceeds 30 characters after trimming
 *                 value:
 *                   status: fail
 *                   message: Username must not exceed 30 characters
 *               invalidUsernameType:
 *                 summary: The JSON username is not a string
 *                 value:
 *                   status: fail
 *                   message: Username must be a string
 *               missingUpdateFields:
 *                 summary: No fields were provided
 *                 value:
 *                   status: fail
 *                   message: Provide at least one field to update
 *               emailChangeRequired:
 *                 summary: Email cannot be changed with profile fields
 *                 value:
 *                   status: fail
 *                   message: Use the email change request to update your email.
 *               invalidNameLength:
 *                 summary: First name is too short
 *                 value:
 *                   status: fail
 *                   message: First name must be at least 3 characters long
 *               unsupportedImageFormat:
 *                 summary: Unsupported image format
 *                 value:
 *                   status: fail
 *                   message: Only images (jpeg, jpg, png, webp) are allowed!
 *               duplicateField:
 *                 summary: A unique field conflicts when the database writes the user
 *                 value:
 *                   status: fail
 *                   message: "Duplicate field value: username: taken_fixture. Please use another value!"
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
 *                 summary: Bearer token signature is invalid
 *                 value:
 *                   status: fail
 *                   message: invalid signature
 *               malformedToken:
 *                 summary: Bearer token is malformed
 *                 value:
 *                   status: fail
 *                   message: jwt malformed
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
router.patch(
  "/me",
  multer.uploadProfilePhoto,
  validate(userSchema.updateProfileSchema),
  userController.updateMyProfile,
);

/**
 * @swagger
 * /api/v1/users/me/email-change:
 *   post:
 *     tags: [Users]
 *     summary: Start a verified change to the account email
 *     description: >-
 *       Recheck the current password and request confirmation at the current and proposed email addresses.
 *       A new request replaces any pending one. It expires after 15 minutes. The current address remains
 *       active until both addresses have been confirmed. Acceptance does not guarantee inbox delivery.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newEmail]
 *             properties:
 *               currentPassword:
 *                 type: string
 *                 format: password
 *                 description: Enter the exact password, including any surrounding spaces. Maximum 72 UTF-8 bytes.
 *               newEmail:
 *                 type: string
 *                 format: email
 *                 example: new-address@example.com
 *     responses:
 *       202:
 *         description: Confirmation requested at both addresses; the active email is unchanged.
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: Confirm the change at both email addresses.
 *       400:
 *         description: Invalid request, unchanged address, or the pending request cannot be confirmed.
 *         content:
 *           application/json:
 *             examples:
 *               currentPasswordByteLimit:
 *                 summary: Current password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Current password must not exceed 72 UTF-8 bytes
 *               missingBody:
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               malformedAddress:
 *                 value:
 *                   status: fail
 *                   message: Email is not valid
 *               sameAddress:
 *                 value:
 *                   status: fail
 *                   message: Use a different email address.
 *               invalidated:
 *                 value:
 *                   status: fail
 *                   message: Email confirmation is invalid or has expired.
 *       401:
 *         description: Sign-in or a current password check is required.
 *         content:
 *           application/json:
 *             examples:
 *               currentPassword:
 *                 value:
 *                   status: fail
 *                   message: Current password is incorrect or the session has changed.
 *               missingAuth:
 *                 value:
 *                   status: fail
 *                   message: missed token. please login
 *       500:
 *         description: The confirmation request could not be completed. The active email is unchanged.
 *         content:
 *           application/json:
 *             example:
 *               status: error
 *               message: Something went wrong!
 */
router.post("/me/email-change", validate(userSchema.requestEmailChangeSchema), emailChangeController.requestChange);

/**
 * @swagger
 * /api/v1/users/me/email-change/confirm:
 *   post:
 *     tags: [Users]
 *     summary: Confirm one address for a pending email change
 *     description: >-
 *       Submit one confirmation value at a time while signed in. Both addresses must be confirmed before
 *       the account email changes. Signing out or changing the password invalidates the pending change.
 *       When the change completes, previously issued password reset values are no longer usable.
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [confirmation]
 *             properties:
 *               confirmation:
 *                 type: string
 *                 description: The confirmation value from one of the two emails.
 *                 example: PASTE_CONFIRMATION_VALUE_HERE
 *     responses:
 *       200:
 *         description: One address confirmed, or both confirmed and the email changed.
 *         content:
 *           application/json:
 *             examples:
 *               waitingForOther:
 *                 value:
 *                   status: success
 *                   message: Email confirmed. Confirm the other address to finish.
 *               changed:
 *                 value:
 *                   status: success
 *                   message: Email address changed.
 *       400:
 *         description: Missing, invalid, expired, or already used confirmation.
 *         content:
 *           application/json:
 *             examples:
 *               missingBody:
 *                 value:
 *                   status: fail
 *                   message: Request body is required
 *               missing:
 *                 value:
 *                   status: fail
 *                   message: Email confirmation is required.
 *               invalidated:
 *                 value:
 *                   status: fail
 *                   message: Email confirmation is invalid or has expired.
 *       401:
 *         description: Sign-in is required.
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: missed token. please login
 *       409:
 *         description: The verified email is unavailable; the active email is unchanged.
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: Email address is unavailable.
 */
router.post("/me/email-change/confirm", validate(userSchema.confirmEmailChangeSchema), emailChangeController.confirmChange);

/**
 * @swagger
 * /api/v1/users/me/password:
 *   patch:
 *     tags:
 *       - Users
 *     summary: Change the authenticated user's password
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - currentPassword
 *               - newPassword
 *             properties:
 *               currentPassword:
 *                 type: string
 *                 format: password
 *                 description: Enter the exact password, including any surrounding spaces. Maximum 72 UTF-8 bytes.
 *                 example: Str0ngP@ssword!
 *               newPassword:
 *                 type: string
 *                 format: password
 *                 description: Maximum 72 UTF-8 bytes. Surrounding spaces are preserved but do not count toward the existing minimum or strength rules.
 *                 example: NewStr0ngP@ssword!
 *     responses:
 *       200:
 *         description: Password changed successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: Password changed successfully
 *       400:
 *         description: Invalid password payload.
 *         content:
 *           application/json:
 *             examples:
 *               passwordByteLimit:
 *                 summary: Password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Password must not exceed 72 UTF-8 bytes
 *               currentPasswordByteLimit:
 *                 summary: Current password exceeds 72 UTF-8 bytes
 *                 value:
 *                   status: fail
 *                   message: Current password must not exceed 72 UTF-8 bytes
 *               missingCurrentPassword:
 *                 summary: Current password field is missing
 *                 value:
 *                   status: fail
 *                   message: Current password is required
 *               shortNewPassword:
 *                 summary: New password is too short
 *                 value:
 *                   status: fail
 *                   message: Password must be at least 8 characters long
 *               samePassword:
 *                 summary: Current and new passwords are the same
 *                 value:
 *                   status: fail
 *                   message: can`t use the same password
 *               weakPassword:
 *                 summary: Password fails model strength validation
 *                 value:
 *                   status: fail
 *                   message: Invalid input data. Password must be at least 8 characters long and include uppercase letters, lowercase letters, numbers, and symbols
 *       401:
 *         description: Authentication failed or current password is wrong
 *         content:
 *           application/json:
 *             examples:
 *               authProtectError:
 *                 summary: Missing or invalid auth token
 *                 value:
 *                   status: fail
 *                   message: missed token. please login
 *               wrongCurrentPassword:
 *                 summary: Current password is wrong
 *                 value:
 *                   status: fail
 *                   message: current password is wrong
 */
router.patch(
  "/me/password",
  validate({ body: userSchema.changePasswordSchema }),
  userController.changeMyPassword,
);

/**
 * @swagger
 * /api/v1/users/{id}/follow:
 *   post:
 *     tags:
 *       - Users
 *     summary: Follow a user
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a222
 *     responses:
 *       201:
 *         description: Follow created successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: follow created successfully
 *               follow:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a333
 *                 follower: 66a1f0d8a2c6d5d8f1e9a111
 *                 following: 66a1f0d8a2c6d5d8f1e9a222
 *                 __v: 0
 *       400:
 *         description: Invalid follow request
 *         content:
 *           application/json:
 *             examples:
 *               invalidFollowerId:
 *                 summary: Invalid user id
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id
 *               followYourself:
 *                 summary: Self follow is rejected
 *                 value:
 *                   status: fail
 *                   message: can`t follow yourself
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
 *         description: Account not found or deleted
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no user found with this id
 *       409:
 *         description: Already following this user
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: You already follow this user
 *   delete:
 *     tags:
 *       - Users
 *     summary: Unfollow a user
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a222
 *     responses:
 *       200:
 *         description: Unfollowed successfully, even if no follow existed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               required: [status, message, follow]
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [success]
 *                 message:
 *                   type: string
 *                 follow:
 *                   type: object
 *                   nullable: true
 *                   enum: [null]
 *                   description: Always null after a successful unfollow request.
 *             example:
 *               status: success
 *               message: unfollowed successfully
 *               follow: null
 *       400:
 *         description: Invalid user ID or self-unfollow. Validation messages can vary.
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
 *               invalidUserId:
 *                 summary: Invalid user id
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id
 *               unfollowYourself:
 *                 summary: Self unfollow is rejected
 *                 value:
 *                   status: fail
 *                   message: can`t unfollow yourself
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
 *         description: Unexpected server error. Internal details are not returned.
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
 *             example:
 *               status: error
 *               message: Something went wrong!
 */
router
  .route("/:id/follow")
  .post(validate(followSchema.followUserSchema), userController.followUser)
  .delete(validate(followSchema.followUserSchema), userController.unfollowUser);

router.use(auth.restrictTo("ADMIN"));

/**
 * @swagger
 * /api/v1/users/update-user-role/{id}:
 *   patch:
 *     tags:
 *       - Users
 *     summary: Update a user's role
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a111
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - newRole
 *             properties:
 *               newRole:
 *                 type: string
 *                 enum: [ADMIN, USER]
 *                 description: Surrounding whitespace is removed and the value is converted to uppercase.
 *                 example: ADMIN
 *     responses:
 *       200:
 *         description: User role updated successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: user role updated successfully
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 email: john@example.com
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: ADMIN
 *                 loggedOutAt: null
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: null
 *                 __v: 0
 *       400:
 *         description: Invalid role or missing user id.
 *         content:
 *           application/json:
 *             examples:
 *               invalidUserId:
 *                 summary: User id is invalid
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id
 *               invalidUserIdFormatAndLength:
 *                 summary: User id has invalid characters and length
 *                 value:
 *                   status: fail
 *                   message: "Provide a valid id, Provide a valid id"
 *               invalidRole:
 *                 summary: Role is invalid
 *                 value:
 *                   status: fail
 *                   message: Role must be either ADMIN or USER
 *               missingRole:
 *                 summary: Role is missing
 *                 value:
 *                   status: fail
 *                   message: Role is required
 *               emptyRole:
 *                 summary: Role is empty or contains only whitespace
 *                 value:
 *                   status: fail
 *                   message: 'Role must be either ADMIN or USER, "newRole" is not allowed to be empty'
 *               invalidRoleType:
 *                 summary: Role is not a string
 *                 value:
 *                   status: fail
 *                   message: 'Role must be either ADMIN or USER, "newRole" must be a string'
 *               missingRequestBody:
 *                 summary: Request body is missing
 *                 value:
 *                   status: fail
 *                   message: provide a valid user role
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
 *       403:
 *         description: Not allowed function
 *         content:
 *           application/json:
 *             examples:
 *               wrongRole:
 *                 summary: This user role is not allowed to do this function
 *                 value:
 *                   status: fail
 *                   message: not allowed to complete this function
 *       409:
 *         description: The action would remove the last active admin.
 *         content:
 *           application/json:
 *             example: { status: fail, message: The last active admin cannot be deleted or demoted. }
 *       503:
 *         description: The connected MongoDB deployment does not support transactions.
 *         content:
 *           application/json:
 *             example: { status: error, message: Account administration requires MongoDB with transaction support. }
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no user found with this id
 */
router.patch(
  "/update-user-role/:id",
  validate(userSchema.updateUserRoleSchema),
  userController.updateUserRole,
);

/**
 * @swagger
 * /api/v1/users/delete-user-account/{id}:
 *   delete:
 *     tags:
 *       - Users
 *     summary: Delete a user account
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           example: 66a1f0d8a2c6d5d8f1e9a111
 *     responses:
 *       200:
 *         description: User deleted successfully
 *         content:
 *           application/json:
 *             example:
 *               status: success
 *               message: user deleted successfully
 *               user:
 *                 _id: 66a1f0d8a2c6d5d8f1e9a111
 *                 username: john_doe
 *                 email: john@example.com
 *                 firstName: John
 *                 lastName: Doe
 *                 profilePhoto: uploads/12344322-2323.jpg
 *                 role: USER
 *                 loggedOutAt: null
 *                 createdAt: 2026-08-01T10:00:00.000Z
 *                 deletedAt: 2026-08-01T10:10:00.000Z
 *                 __v: 0
 *       400:
 *         description: Invalid user id.
 *         content:
 *           application/json:
 *             examples:
 *               invalidUserId:
 *                 summary: User id fails validation
 *                 value:
 *                   status: fail
 *                   message: Provide a valid id, Provide a valid id
 *       403:
 *         $ref: '#/components/responses/AdminRequired'
 *       409:
 *         description: The action would remove the last active admin.
 *         content:
 *           application/json:
 *             example: { status: fail, message: The last active admin cannot be deleted or demoted. }
 *       503:
 *         description: The connected MongoDB deployment does not support transactions.
 *         content:
 *           application/json:
 *             example: { status: error, message: Account administration requires MongoDB with transaction support. }
 *       404:
 *         description: User not found
 *         content:
 *           application/json:
 *             example:
 *               status: fail
 *               message: no user found with this id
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
router.delete(
  "/delete-user-account/:id",
  validate(userSchema.deleteUserAccountSchema),
  userController.deleteUserAccount,
);

module.exports = router;
