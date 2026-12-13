// Minimal in-memory, fixed-window rate limiter (single server process).
// If the server runs behind a reverse proxy, set TRUST_PROXY so req.ip is the
// real client address; otherwise every visitor shares the proxy's address.

function createLimiter({ windowMs, max, message, now = () => Date.now() }) {
  const hits = new Map();

  function entryFor(key) {
    const time = now();
    let entry = hits.get(key);
    if (!entry || time >= entry.resetAt) {
      entry = { count: 0, resetAt: time + windowMs };
      hits.set(key, entry);
    }
    return entry;
  }

  // Drop expired entries now and then so memory stays bounded.
  function sweep() {
    const time = now();
    for (const [key, entry] of hits) if (time >= entry.resetAt) hits.delete(key);
  }
  const timer = setInterval(sweep, Math.min(windowMs, 10 * 60 * 1000));
  timer.unref();

  function reject(res, entry) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now()) / 1000));
    res.set("Retry-After", String(retryAfter));
    return res.status(429).json({ message });
  }

  return {
    // Counts every request.
    middleware(req, res, next) {
      const entry = entryFor(req.ip);
      if (entry.count >= max) return reject(res, entry);
      entry.count += 1;
      next();
    },

    // Counts only failed attempts (response status 401). A correct password is
    // never blocked by earlier typos once the window has room, and attackers
    // are stopped after `max` failures.
    failuresOnly(req, res, next) {
      const entry = entryFor(req.ip);
      if (entry.count >= max) return reject(res, entry);
      res.on("finish", () => {
        if (res.statusCode === 401) entryFor(req.ip).count += 1;
      });
      next();
    }
  };
}

module.exports = { createLimiter };
