const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { loadConfig, validateEnv, envWarnings } = require("./config");

const VALID_HASH = "$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234";
const validEnv = () => ({ JWT_SECRET: "x".repeat(48), ADMIN_USERNAME: "owner", ADMIN_PASSWORD_HASH: VALID_HASH });

test("defaults keep the original port, database and uploads locations", () => {
  const config = loadConfig({});
  assert.equal(config.port, 5000);
  assert.equal(config.databasePath, path.join(__dirname, "orders.db"));
  assert.equal(config.uploadsDirectory, path.join(__dirname, "uploads"));
  assert.equal(config.backupsDirectory, null);
  assert.equal(config.siteDirectory, null);
});

test("relative paths resolve from the backend folder; absolute paths are kept", () => {
  // path.resolve keeps this correct on Windows too, where "/srv" gains a drive letter.
  const uploads = path.resolve("/srv/uploads");
  const config = loadConfig({ PORT: "8080", DATABASE_PATH: "./data/shop.db", UPLOADS_DIR: uploads });
  assert.equal(config.port, 8080);
  assert.equal(config.databasePath, path.join(__dirname, "data", "shop.db"));
  assert.equal(config.uploadsDirectory, uploads);
});

test("a complete environment has no problems", () => {
  assert.deepEqual(validateEnv(validEnv()), []);
  assert.deepEqual(envWarnings(validEnv()), []);
});

test("reports each missing required variable", () => {
  const problems = validateEnv({ ADMIN_USERNAME: "  " });
  assert.equal(problems.length, 3);
  assert.ok(problems.some((p) => p.startsWith("JWT_SECRET")));
  assert.ok(problems.some((p) => p.startsWith("ADMIN_USERNAME")));
  assert.ok(problems.some((p) => p.startsWith("ADMIN_PASSWORD_HASH")));
});

test("rejects a plain-text password in place of a bcrypt hash", () => {
  const problems = validateEnv({ ...validEnv(), ADMIN_PASSWORD_HASH: "hunter2" });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /bcrypt/);
});

test("rejects invalid ports", () => {
  for (const PORT of ["abc", "0", "70000", "50.5"]) {
    assert.equal(validateEnv({ ...validEnv(), PORT }).length, 1, `PORT=${PORT}`);
  }
});

test("warns about short JWT secrets without blocking startup", () => {
  const env = { ...validEnv(), JWT_SECRET: "short" };
  assert.deepEqual(validateEnv(env), []);
  assert.equal(envWarnings(env).length, 1);
});

test("on Railway, refuses to start unless orders are saved on the attached volume", () => {
  const railway = { ...validEnv(), RAILWAY_PROJECT_ID: "p", DATABASE_PATH: "/data/orders.db", UPLOADS_DIR: "/data/uploads" };
  assert.match(validateEnv(railway)[0], /No storage is attached/);
  assert.match(validateEnv({ ...railway, RAILWAY_VOLUME_MOUNT_PATH: "/other" })[0], /mount path to \/data/);
  assert.match(validateEnv({ ...railway, RAILWAY_VOLUME_MOUNT_PATH: "/dat" })[0], /mount path to \/data/);
  assert.deepEqual(validateEnv({ ...railway, RAILWAY_VOLUME_MOUNT_PATH: "/data" }), []);
});
