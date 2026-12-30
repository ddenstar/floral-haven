// Starts the real Express app against a throwaway database and uploads folder.
// Every setting is forced so tests can never touch orders.db or a real .env.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");

const ADMIN_USERNAME = "test-admin";
const ADMIN_PASSWORD = "correct-horse-battery";

async function startTestServer() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "floral-haven-test-"));

  process.env.DATABASE_PATH = path.join(directory, "test.db");
  process.env.UPLOADS_DIR = path.join(directory, "uploads");
  const site = path.join(directory, "site");
  fs.mkdirSync(path.join(site, "assets"), { recursive: true });
  fs.writeFileSync(path.join(site, "index.html"), "<p>shop page</p>");
  fs.writeFileSync(path.join(site, "assets", "app-1.js"), "1");
  process.env.SITE_DIR = site;
  process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-validation";
  process.env.ADMIN_USERNAME = ADMIN_USERNAME;
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync(ADMIN_PASSWORD, 4);
  // Trust X-Forwarded-For so each request can present its own client address:
  // rate limits apply per address, and tests pick one with the `ip` option.
  process.env.TRUST_PROXY = "1";
  process.env.CORS_ORIGINS = "";

  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(__dirname) && !key.includes("node_modules")) delete require.cache[key];
  }

  const { app, db } = require("./server");
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  let addressCounter = 0;
  const nextAddress = () => `10.${(++addressCounter >> 16) & 255}.${(addressCounter >> 8) & 255}.${addressCounter & 255}`;

  async function request(method, url, { body, token, headers = {}, ip } = {}) {
    const response = await fetch(baseUrl + url, {
      method,
      headers: {
        "X-Forwarded-For": ip || nextAddress(),
        ...(body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: response.status, body: json, text, headers: response.headers };
  }

  async function adminToken() {
    const response = await request("POST", "/api/admin/login", {
      body: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD }
    });
    if (response.status !== 200) throw new Error(`Admin login failed: ${response.status}`);
    return response.body.token;
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }

  return { request, adminToken, close, db, directory, baseUrl };
}

// A YYYY-MM-DD date `days` from today (UTC), so fixtures never go stale.
function futureDate(days = 30) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

module.exports = { startTestServer, futureDate, ADMIN_USERNAME, ADMIN_PASSWORD };
