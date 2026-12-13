const { test } = require("node:test");
const assert = require("node:assert/strict");
const v = require("./validation");
const { createLimiter } = require("./rateLimit");
const { isAllowedOrigin, loadConfig, validateEnv } = require("./config");

test("emails and phones", () => {
  for (const ok of ["a@b.co", " Alex@Example.com "]) assert.ok(v.isEmail(ok), ok);
  for (const bad of ["", "a@b", "a b@c.d", "@b.co", 5, null]) assert.ok(!v.isEmail(bad), String(bad));
  for (const ok of ["555-0100", "+1 (416) 555-0199", "416.555.0199"]) assert.ok(v.isPhone(ok), ok);
  for (const bad of ["123", "call me", "", "1".repeat(31), 5550100]) assert.ok(!v.isPhone(bad), String(bad));
});

test("dates: real calendar days, today onward with one day of slack", () => {
  assert.equal(v.parseDate(" 2027-02-28 "), "2027-02-28");
  for (const bad of ["2027-02-29", "2027-13-01", "27-1-1", "", 20270101]) assert.equal(v.parseDate(bad), null);

  const now = new Date("2026-12-12T03:00:00Z"); // evening of Dec 11 in North America
  assert.ok(v.isUpcomingDate("2026-12-11", { now }), "yesterday in UTC is still today for customers behind UTC");
  assert.ok(v.isUpcomingDate("2026-12-12", { now }));
  assert.ok(!v.isUpcomingDate("2026-12-10", { now }));
  assert.ok(v.isUpcomingDate("2027-12-12", { now, maxDaysAhead: 365 }));
  assert.ok(!v.isUpcomingDate("2027-12-13", { now, maxDaysAhead: 365 }));
});

test("prices, stock, active flags and text", () => {
  for (const ok of [0.01, 30, 74.99, 100000]) assert.ok(v.isPrice(ok), String(ok));
  for (const bad of [0, -1, NaN, Infinity, "30", 10.555, 100000.01]) assert.ok(!v.isPrice(bad), String(bad));
  for (const ok of [0, 1, 100000]) assert.ok(v.isStock(ok));
  for (const bad of [-1, 1.5, "2", 100001]) assert.ok(!v.isStock(bad));
  assert.equal(v.toActiveFlag(true), 1);
  assert.equal(v.toActiveFlag(0), 0);
  assert.equal(v.toActiveFlag("1"), null);
  assert.equal(v.cleanText("  hi  ", 5), "hi");
  assert.equal(v.cleanText("   ", 5), null);
  assert.equal(v.cleanText(undefined, 5, { required: false }), "");
  assert.equal(v.cleanText("toolong", 5), null);
  assert.equal(v.cleanText({}, 5), null);
});

test("image keys: catalog names and our uploads only", () => {
  for (const ok of ["pinkVase", "selected-roses-variant.jpg", "/uploads/1797122128573-475278465.png"]) {
    assert.ok(v.isSafeImageKey(ok), ok);
  }
  for (const bad of ["", "javascript:alert(1)", "https://x.example/a.png", "/uploads/../server.js", "/etc/passwd", "../a", "a b", 7]) {
    assert.ok(!v.isSafeImageKey(bad), String(bad));
  }
});

test("rate limiter blocks after max and resets after the window", () => {
  let time = 0;
  const limiter = createLimiter({ windowMs: 1000, max: 2, message: "slow down", now: () => time });
  const res = () => {
    const r = { statusCode: 200, headers: {}, set(k, val) { this.headers[k] = val; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
    return r;
  };
  const call = () => { const r = res(); let passed = false; limiter.middleware({ ip: "1.1.1.1" }, r, () => { passed = true; }); return passed ? 200 : r.statusCode; };
  assert.deepEqual([call(), call(), call()], [200, 200, 429]);
  time = 999;
  assert.equal(call(), 429);
  time = 1000;
  assert.equal(call(), 200);
});

test("CORS origin rules", () => {
  assert.ok(isAllowedOrigin(undefined, []));
  assert.ok(isAllowedOrigin("http://localhost:5173", []));
  assert.ok(isAllowedOrigin("http://127.0.0.1:4173", []));
  assert.ok(!isAllowedOrigin("https://ddenstar.github.io", []));
  assert.ok(!isAllowedOrigin("http://localhost.evil.example", []));

  const { corsOrigins } = loadConfig({ CORS_ORIGINS: " https://ddenstar.github.io/ , https://shop.example " });
  assert.deepEqual(corsOrigins, ["https://ddenstar.github.io", "https://shop.example"]);
  assert.ok(isAllowedOrigin("https://ddenstar.github.io", corsOrigins));
  assert.ok(!isAllowedOrigin("http://localhost:5173", corsOrigins), "explicit list replaces the localhost default");
});

test("config rejects malformed CORS_ORIGINS and TRUST_PROXY", () => {
  const base = { JWT_SECRET: "x".repeat(40), ADMIN_USERNAME: "a", ADMIN_PASSWORD_HASH: "$2b$12$" + "a".repeat(53) };
  assert.deepEqual(validateEnv(base), []);
  assert.equal(validateEnv({ ...base, CORS_ORIGINS: "https://ddenstar.github.io/floral-haven" }).length, 1);
  assert.equal(validateEnv({ ...base, TRUST_PROXY: "yes" }).length, 1);
  assert.deepEqual(validateEnv({ ...base, CORS_ORIGINS: "https://a.example,http://localhost:5173", TRUST_PROXY: "1" }), []);
});
