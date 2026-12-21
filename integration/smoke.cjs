const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const mongoose = require("mongoose");

const disposableMongo = require("./disposableMongo.cjs");

function listen(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => resolve(server));
    server.once("error", reject);
  });
}

function closeHttp(server) {
  if (!server) return Promise.resolve();
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

test("local API smoke", { timeout: 45_000 }, async (t) => {
  for (const name of ["MONGODB_URI", "JWT_SECRET", "SENDGRID_API_KEY"]) {
    assert.ok(!(name in process.env), `Unsafe test environment: ${name} must not be inherited`);
  }
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "cp-smoke-"));
  const cwd = process.cwd();
  let replica, standalone, server;
  try {
    replica = await disposableMongo(directory, true);
    await mongoose.connect(replica.uri, { serverSelectionTimeoutMS: 5000 });

    process.chdir(directory);
    process.env.JWT_SECRET = "disposable-integration-fixture-never-use-for-deployment";
    const mail = [];
    const emailUtils = require("../src/utils/emailUtils");
    const sendEmail = emailUtils.sendEmail;
    emailUtils.sendEmail = async (message) => { mail.push(message); };
    try {
      server = await listen(require("../src/app"));
      const spec = require("../src/config/swagger");
      const base = `http://127.0.0.1:${server.address().port}`;
      async function request(method, route, { input, form, token, status = 200 } = {}) {
        const headers = {};
        if (input !== undefined) headers["content-type"] = "application/json";
        if (token) headers.authorization = `Bearer ${token}`;
        const response = await fetch(`${base}${route}`, {
          method, headers, signal: AbortSignal.timeout(5000),
          body: form ?? (input === undefined ? undefined : JSON.stringify(input)),
        });
        assert.equal(response.status, status, `${method} ${route}`);
        return response.json();
      }
      async function expectReadiness(status) {
        const response = await fetch(`${base}/ready`, { signal: AbortSignal.timeout(5000) });
        assert.equal(response.status, status);
        assert.equal(response.headers.get("cache-control"), "no-store");
        assert.deepEqual(await response.json(), spec.paths["/ready"].get.responses[status].content["application/json"].example);
        const head = await fetch(`${base}/ready`, { method: "HEAD", signal: AbortSignal.timeout(5000) });
        assert.equal(head.status, status);
        assert.equal(head.headers.get("cache-control"), "no-store");
        assert.equal(await head.text(), "");
      }
      const liveness = { status: "success", message: "app works well." };
      assert.deepEqual(await request("GET", "/health"), liveness);
      await expectReadiness(200);
      function success(route, status, result, name) {
        const content = spec.paths[route].post.responses[status].content["application/json"];
        const shown = name ? content.examples[name].value : content.example;
        assert.deepEqual(Object.keys(result).sort(), Object.keys(shown).sort());
        assert.equal(result.status, shown.status);
        assert.equal(result.message, shown.message);
      }

      const email = "smoke@example.invalid";
      const original = "SmokeFixture8!";
      const replacement = "RecoveredFixture9!";
      const signup = "/api/v1/users/signup", login = "/api/v1/users/login", logout = "/api/v1/users/logout";
      const recovery = "/api/v1/users/forgot-password", reset = "/api/v1/users/reset-password";
      const posts = "/api/v1/posts", following = "/api/v1/posts/followings-posts";
      const registered = await request("POST", signup, {
        input: { email, username: "smoke_reader", firstName: "Smoke", lastName: "Reader", password: original },
      });
      success(signup, 200, registered);
      assert.ok(registered.token);
      assert.equal(registered.user.password, undefined);
      const first = await request("POST", login, { input: { email, password: original } });
      success(login, 200, first);
      assert.equal(first.user._id, registered.user._id);
      const created = await request("POST", posts, { token: first.token, input: { text: "Smoke fixture post" }, status: 201 });
      success(posts, 201, created, "withoutPhotos");
      assert.equal(created.post.publisher, first.user._id);
      const feed = await request("GET", `${posts}?newestFirst=true`);
      assert.deepEqual(feed.posts.map((post) => post._id), [created.post._id]);
      await request("GET", following, { token: first.token });
      success(logout, 200, await request("POST", logout, { token: first.token }));
      await request("GET", following, { token: first.token, status: 401 });
      success(recovery, 200, await request("POST", recovery, { input: { email } }));
      assert.equal(mail.length, 1);
      assert.equal(mail[0].to, email);
      const token = mail[0].text.match(/^Your one-time reset token: ([0-9a-f]{64})$/m)?.[1];
      assert.ok(token);
      success(reset, 200, await request("POST", reset, { input: { resetToken: token, newPassword: replacement } }));
      const resumed = await request("POST", login, { input: { email, password: replacement } });
      success(login, 200, resumed);
      assert.equal(resumed.user._id, first.user._id);
      await request("GET", following, { token: resumed.token });
      await t.test("first admin bootstrap and the last-admin invariant", () =>
        require("./adminInvariant.cjs").verifyReplica({ base, request, spec, mongoUri: replica.uri }),
      );
      await t.test("ownership, moderation and image lifecycle", () =>
        require("./ownershipMedia.cjs")({ base, request, spec, owner: resumed }),
      );
      await t.test("explicit repeatable like and unlike", () =>
        require("./likeState.cjs")({ request, spec, owner: resumed, post: created.post }),
      );
      await t.test("visibility of posts, interactions and images after account deletion", () =>
        require("./accountVisibility.cjs")({ base, request, owner: resumed }),
      );
      await t.test("authenticated comment listing and cursor pagination", () =>
        require("./commentListing.cjs")({ base, request, spec, owner: resumed }),
      );
      await t.test("active like totals and private own-like read state", () =>
        require("./likeReadViews.cjs")({ base, request, spec, owner: resumed }),
      );
      await t.test("public profile post pagination with independent totals", () =>
        require("./profilePaging.cjs")({ request, spec, owner: resumed }),
      );
      await t.test("Unicode post text length, photos and existing long text", () =>
        require("./postTextLength.cjs")({ request, spec, owner: resumed }),
      );
      await t.test("feed query plans preserve visible page membership", () =>
        require("./feedQueryPlans.cjs")({ request }),
      );
      // Simulate loss of MongoDB after the HTTP server is already listening.
      await mongoose.disconnect();
      await expectReadiness(503);
      assert.deepEqual(await request("GET", "/health"), liveness);
      const unavailable = await fetch(`${base}/uploads/visibility-shared-post.png`, { signal: AbortSignal.timeout(5000) });
      assert.equal(unavailable.status, 503);
      assert.equal(unavailable.headers.get("cache-control"), "no-store");
      assert.equal((await unavailable.json()).message, "Image availability could not be checked.");
      await replica.close();
      replica = null;
      await t.test("standalone MongoDB refuses only the guarded admin account operations", async () => {
        standalone = await disposableMongo(directory, false);
        await mongoose.connect(standalone.uri, { serverSelectionTimeoutMS: 5000 });
        await expectReadiness(200);
        await require("./adminInvariant.cjs").verifyStandalone({ request, spec, mongoUri: standalone.uri });
      });
    } finally {
      emailUtils.sendEmail = sendEmail;
      delete process.env.JWT_SECRET;
    }
  } finally {
    process.chdir(cwd);
    try {
      try { await closeHttp(server); } finally { await mongoose.disconnect(); }
    } finally {
      try {
        try { if (replica) await replica.close(); } finally { if (standalone) await standalone.close(); }
      } finally { await fs.rm(directory, { recursive: true, force: true }); }
    }
  }
});
