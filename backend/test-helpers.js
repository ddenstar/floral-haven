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
  process.env.JWT_SECRET = "test-secret-that-is-long-enough-for-validation";
  process.env.ADMIN_USERNAME = ADMIN_USERNAME;
  process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync(ADMIN_PASSWORD, 4);

  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(__dirname) && !key.includes("node_modules")) delete require.cache[key];
  }

  const { app, db } = require("./server");
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(method, url, { body, token, headers = {} } = {}) {
    const response = await fetch(baseUrl + url, {
      method,
      headers: {
        ...(body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    return { status: response.status, body: json, text };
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

module.exports = { startTestServer, ADMIN_USERNAME, ADMIN_PASSWORD };
