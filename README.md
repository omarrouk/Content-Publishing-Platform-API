# Content Publishing Platform API

An Express and MongoDB API for publishing posts, following users, and interacting with their posts. The API also supports profile photos, likes, comments, and admin moderation.

## Requirements

- Node.js 20.19 or newer and npm
- A MongoDB instance for running the API
- A SendGrid account only if you want to send password-recovery or account email-change messages

The main dependencies are Express for HTTP, Mongoose for data access, Joi for request validation, Multer and Sharp for image uploads, and Swagger UI for the API reference.

## Run locally

1. Install the locked dependencies from the project directory:

   ```bash
   npm ci
   ```

2. If you do not already have a local `.env`, copy [`.env.example`](.env.example) to `.env`. The example leaves credentials blank. Fill in the required values privately in `.env`; keep any existing `.env` rather than replacing it. The app reads these settings:

   | Variable | Purpose |
   | --- | --- |
   | `MONGODB_URI` | MongoDB connection for the API. |
   | `JWT_SECRET` | Signing secret for login sessions. |
   | `SENDGRID_API_KEY` | Sends password-recovery and email-change messages through SendGrid. |
   | `SENDGRID_FROM_EMAIL` | Optional verified sender for these emails. If omitted or blank, the existing sender is used. |
   | `PORT` | Overrides the HTTP port. |
   | `NODE_ENV` | Controls which error details are shown. |

   `MONGODB_URI` and `JWT_SECRET` are required. The server starts listening only after the initial MongoDB connection succeeds. If startup fails, check the server log for the missing variable names or the connection failure. `SENDGRID_API_KEY` is optional for startup and required for sending email.

   Configure `SENDGRID_FROM_EMAIL` only with an address already verified in your SendGrid account. Its format is checked when sending, not at startup.

   Keep `.env` out of Git.

3. Build the API reference and start the development server:

   ```bash
   npm run build:docs
   npm start
   ```

   `npm start` uses Nodemon to restart the server when files change. Open `/api-docs` on the running server for endpoint parameters, request examples, and response examples. After editing the API documentation, run `npm run build:docs` again and restart the server if needed. `/health` reports that the HTTP process is responding; it does not check MongoDB.

`GET /ready` checks whether the configured MongoDB connection reaches an endpoint reporting primary write availability. It returns `200` when that check passes and `503` if the connection is unavailable, the check fails, or it exceeds 750 ms. It makes no database write and does not check email or other dependencies. Responses are not cached and contain no connection details. The `/health` behavior and hosting settings stay separate.

On `SIGTERM`, the server stops accepting connections, waits for active HTTP requests to finish, and then closes MongoDB. The app does not impose its own shutdown timeout.

## Build and run on Render

For a Node web service, set the **Build Command** to:

```bash
npm ci --include=dev && npm run build:docs && npm prune --omit=dev
```

Set the **Start Command** to:

```bash
node server.js
```

The build creates `generated/openapi.json` before removing development dependencies. The server serves that file at `/api-docs`; it doesn't need the documentation generator at runtime. The file is not committed. Run generation on every build and keep the generated file with the server files. If the file is missing or invalid, startup fails with a command to regenerate it. Keep the existing environment variables configured for the service.

## First administrator

Normal signup creates a `USER`. To assign the first administrator to an existing active account, sign up the account, verify its ID and the database configured in `MONGODB_URI`, then run this command locally:

```bash
npm run bootstrap:admin -- <existing-account-id>
```

The command does not create an account or password and refuses to run if an admin already exists or bootstrap already completed. There is no public bootstrap endpoint. After bootstrap, admins can use the existing account administration routes. Deleting or demoting the last active admin returns `409`, including when overlapping operations would otherwise leave none.

Bootstrap, role updates, and account deletions require a transaction-capable MongoDB replica set or sharded cluster. The admin account routes return `503` on standalone MongoDB instead of performing an unguarded change. Other routes can still use a standalone database. For production, use a replica set with multiple members or another supported MongoDB deployment.

## Using the API

- `/api/v1/users` handles accounts, sessions, profile updates, and following.
- `/api/v1/posts` handles the public and following feeds, posts, likes, and comments.
- `/api/v1/comments` contains the admin comment deletion endpoint.

For endpoints that require authentication, send the token returned by login in the `Authorization` header with the `Bearer` scheme.

Public profiles at `GET /api/v1/users/{id}` return 10 visible posts by default, newest first. Use the `page` query parameter (starting at 1) and `limit` (up to 100) to read more. The `numOfPosts` field is the total number of visible posts on that profile, not the page size. A page beyond the last result has an empty `posts` array. This does not affect either feed's ordering.

Signing out, changing the password, or resetting the password invalidates earlier sessions for the account. Sign in again to receive a new session without waiting for a clock tick. Existing tokens can still be used until their normal expiry or the next invalidation. Update all serving instances before relying on the new behavior; old instances still use the earlier time check.

Use `PUT /api/v1/posts/{id}/like` to like a post or `DELETE /api/v1/posts/{id}/like` to unlike it. Repeating the same request leaves the same state. Both require sign-in and return `200` with the like or `like: null`, respectively.

Both feeds include `likeCount` per post, counting likes from active accounts without listing who liked it. The public feed stays available without signing in and never returns your personal like state. After signing in, use `GET /api/v1/posts/{id}/like` to read your own `liked` value. It returns `true` or `false` for a visible post and is not stored by caches.

Both feeds omit posts by deleted accounts before paging, without changing the public feed's default shuffle. Likes and adding or editing comments on hidden posts return `404`. Account deletion retains posts, comments, likes, following records, and image files.

Read a post's comments with `GET /api/v1/posts/{id}/comments` after signing in. It returns the newest visible comments first, 10 by default and up to 100 with `limit`. If `nextCursor` is not null, pass it as the `cursor` query parameter on the next request for that post. Deleted comments and comments by deleted accounts are excluded. A post with no visible comments returns an empty list; an unavailable post returns `404`. The response does not include a total count or private author fields.

Post text must be nonblank and at most 5000 UTF-16 code units after trimming leading and trailing whitespace, for both creation and edits. A simple emoji such as 😀 counts as two units. Longer text is rejected with `400`, never cut off. Existing text is not changed. Multipart request and image limits are separate and unchanged.

Image uploads use multipart form data. Posts accept up to four images; a profile accepts one image. JPEG, PNG, and WebP are supported. Uploaded and saved images are limited to 5 MiB each. The API serves saved images from `/uploads`. The complete multipart body, including fields and framing, is limited to 29 MiB for new posts and 14 MiB for signup and profile updates. Over-limit bodies return `413` before any upload is saved. That caps what the parser accepts, not bytes already in transit; the server may drain incoming data to return the error.

An image link returns `404` when its only references are hidden, such as deleted posts or posts and profiles belonging to deleted accounts. The file stays on disk. A visible post or active profile that shares the image keeps it available. Active images and files without known references keep the same URLs; cached responses must be revalidated. The API cannot recall copies that were already downloaded.

Replacing a profile photo keeps the same upload URL format. After a confirmed change, the API removes the previous file if no user or post references it. An unconfirmed change, a shared file, or a cleanup failure leaves the previous file in place. Updating other profile fields does not change the photo.

`GET` returns the file contents. `HEAD` reports the same availability without a body. If the server cannot check visibility in MongoDB, image requests return `503` temporarily without any image data.

## Tests

```bash
npm test
```

This regenerates the API reference, then runs the Node.js test runner. The default test suite does not need a running MongoDB instance or SendGrid credentials.


The `Project checks` GitHub Actions workflow runs `npm test` in development and production on Node.js 22 for pushes to `coding` and pull requests targeting `coding`. Its jobs run on a standard hosted runner only while the repository is public. It does not deploy, use repository secrets, or run the MongoDB integration suite described below.

### Local integration smoke test

With `mongod` installed locally on a Unix-like system, run:

```bash
npm run test:integration
```

If `mongod` is not on `PATH`, set `MONGOD_BIN` to its executable path. The test connects to temporary MongoDB instances (a replica set and a standalone) over private Unix sockets and runs the API and replica-set traffic on loopback. It does not use your `.env`, database, or mail service. It checks first admin bootstrap and last-admin protection, signup, login, sign-out, password recovery with fake mail, posting, ownership and moderation, repeatable likes and their read views, paginated comment and public profile reading, post text limits, photo replacement, and the visibility of posts and images after account deletion. It removes its temporary resources afterward. Set `NODE_ENV=production` to check production responses; the default is development.
