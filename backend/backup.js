// Daily copies of the SQLite database.
//
// Uses SQLite's own online backup, so a copy made while an order is being saved
// is still complete and valid. Copying the .db file by hand is not safe.
// These copies sit on the same disk as the database: they undo mistakes, but do
// not protect against losing the disk. Download one regularly (see DEPLOYMENT.md).
const fs = require("node:fs");
const path = require("node:path");

const BACKUP_NAME = /^orders-\d{4}-\d{2}-\d{2}\.db$/;
const CHECK_EVERY_MS = 60 * 60 * 1000;

// Makes today's (UTC) copy if it does not exist yet, then removes the oldest
// copies beyond `keep`. Returns the new file's path, or null if already done.
async function backupOnce(db, directory, { keep = 14, now = new Date() } = {}) {
  fs.mkdirSync(directory, { recursive: true });
  const target = path.join(directory, `orders-${now.toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(target)) return null;

  // Write under another name first, so a half-finished copy never looks usable.
  const partial = `${target}.partial`;
  fs.rmSync(partial, { force: true });
  await db.backup(partial);
  fs.renameSync(partial, target);

  const copies = fs.readdirSync(directory).filter((name) => BACKUP_NAME.test(name)).sort();
  for (const name of copies.slice(0, Math.max(0, copies.length - keep))) {
    fs.rmSync(path.join(directory, name));
  }
  return target;
}

// Backs up now, then checks every hour whether a new day needs a copy.
// A failed backup is logged and retried; it never stops the shop.
function startBackups(db, directory) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const file = await backupOnce(db, directory);
      if (file) console.log(`Database backup saved: ${path.basename(file)}`);
    } catch (error) {
      console.error("Database backup failed:", error);
    } finally {
      running = false;
    }
  };
  run();
  const timer = setInterval(run, CHECK_EVERY_MS);
  timer.unref();
  return () => clearInterval(timer);
}

module.exports = { backupOnce, startBackups };
