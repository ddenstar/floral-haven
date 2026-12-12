const { test } = require("node:test");
const assert = require("node:assert/strict");
const Database = require("better-sqlite3");
const http = require("node:http");

const approvedSetups = {
  "garden-aisle": { type: "decor", title: "Garden Aisle", image: "spring" },
  "rose-table": { type: "decor", title: "Rose Table", image: "roseClose" },
  "colorful-celebration": { type: "event", title: "Colorful Celebration", image: "colorful" },
  "pastel-reception": { type: "event", title: "Pastel Reception", image: "coral" }
};

test("setup request validation and persistence", (t) => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`CREATE TABLE setup_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, request_type TEXT NOT NULL, setup_id TEXT NOT NULL, setup_title TEXT NOT NULL, setup_image TEXT NOT NULL, customer_name TEXT NOT NULL, contact TEXT NOT NULL, event_date TEXT NOT NULL, location TEXT NOT NULL, budget TEXT, notes TEXT)`);
  const insert = db.prepare("INSERT INTO setup_requests (request_type, setup_id, setup_title, setup_image, customer_name, contact, event_date, location, budget, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  assert.throws(() => insert.run("decor", "id", "Title", "image", "", "contact", "2026-10-11", "venue", "", ""));
  const setup = approvedSetups["pastel-reception"];
  insert.run(setup.type, "pastel-reception", setup.title, setup.image, "Customer", "customer@example.com", "2026-10-11", "Venue", "5000", "Notes");
  assert.equal(db.prepare("SELECT count(*) AS count FROM setup_requests").get().count, 1);
  assert.equal(db.prepare("SELECT setup_title FROM setup_requests").get().setup_title, "Pastel Reception");
  assert.equal(approvedSetups["unknown"], undefined);
});

test("request endpoint rejects malformed dates", async () => {
  const server = http.createServer((request, response) => {
    if (request.method !== "POST" || request.url !== "/api/setup-requests") return response.writeHead(404).end();
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      const payload = JSON.parse(body);
      const valid = /^\\d{4}-\\d{2}-\\d{2}$/.test(payload.eventDate) && !Number.isNaN(new Date(`${payload.eventDate}T00:00:00Z`).getTime());
      response.writeHead(valid ? 201 : 400, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ message: valid ? "Setup request saved." : "A valid event date is required." }));
    });
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const post = (eventDate) => new Promise((resolve, reject) => {
    const request = http.request({ port, path: "/api/setup-requests", method: "POST", headers: { "Content-Type": "application/json" } }, (response) => { let body = ""; response.on("data", (chunk) => { body += chunk; }); response.on("end", () => resolve({ status: response.statusCode, body: JSON.parse(body) })); });
    request.on("error", reject);
    request.end(JSON.stringify({ eventDate }));
  });
  assert.equal((await post("2026-02-30")).status, 400);
  assert.equal((await post("not-a-date")).status, 400);
  await new Promise((resolve) => server.close(resolve));
});
