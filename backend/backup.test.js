const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const { backupOnce } = require("./backup");

test("backs up once a day, keeps the newest copies and leaves other files alone", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "floral-haven-backup-"));
  const directory = path.join(root, "backups");
  const db = new Database(path.join(root, "shop.db"));
  try {
    db.exec("CREATE TABLE orders (id INTEGER PRIMARY KEY, note TEXT); INSERT INTO orders (note) VALUES ('roses')");

    const first = await backupOnce(db, directory, { keep: 2, now: new Date("2026-01-01T10:00:00Z") });
    assert.equal(path.basename(first), "orders-2026-01-01.db");
    assert.equal(await backupOnce(db, directory, { keep: 2, now: new Date("2026-01-01T23:00:00Z") }), null);

    const copy = new Database(first, { readonly: true });
    assert.equal(copy.pragma("integrity_check", { simple: true }), "ok");
    assert.equal(copy.prepare("SELECT note FROM orders").get().note, "roses");
    copy.close();

    fs.writeFileSync(path.join(directory, "keep-me.txt"), "x");
    await backupOnce(db, directory, { keep: 2, now: new Date("2026-01-02T10:00:00Z") });
    await backupOnce(db, directory, { keep: 2, now: new Date("2026-01-03T10:00:00Z") });
    assert.deepEqual(fs.readdirSync(directory).sort(),
      ["keep-me.txt", "orders-2026-01-02.db", "orders-2026-01-03.db"]);
  } finally {
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
