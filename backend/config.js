const path = require("path");

const REQUIRED_ENV = ["JWT_SECRET", "ADMIN_USERNAME", "ADMIN_PASSWORD_HASH"];
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function loadConfig(env = process.env) {
  const port = env.PORT === undefined || env.PORT === "" ? 5000 : Number(env.PORT);

  return {
    port,
    // Relative paths are resolved from the backend folder, not the shell's working directory.
    databasePath: path.resolve(__dirname, env.DATABASE_PATH || "orders.db"),
    uploadsDirectory: path.resolve(__dirname, env.UPLOADS_DIR || "uploads"),
    // Folder with the built website. Empty: this server only answers API requests.
    siteDirectory: env.SITE_DIR ? path.resolve(__dirname, env.SITE_DIR) : null,
    // Folder for daily database copies. Empty: no automatic backups (development).
    backupsDirectory: env.BACKUP_DIR ? path.resolve(__dirname, env.BACKUP_DIR) : null,
    // Comma-separated list of sites allowed to call the API from a browser,
    // e.g. "https://ddenstar.github.io". Empty: only localhost / 127.0.0.1 (development).
    corsOrigins: (env.CORS_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean),
    // Number of reverse proxies in front of the server (0 = none).
    trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) : 0
  };
}

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

// Whether a browser Origin header may call the API.
function isAllowedOrigin(origin, corsOrigins) {
  if (!origin) return true; // same-origin requests, curl, server-to-server
  if (corsOrigins.length) return corsOrigins.includes(origin);
  return LOCAL_ORIGIN.test(origin);
}

// Returns a list of problems that would stop the server from working correctly.
function validateEnv(env = process.env) {
  const problems = [];

  for (const name of REQUIRED_ENV) {
    if (!env[name] || !String(env[name]).trim()) {
      problems.push(`${name} is not set.`);
    }
  }

  if (env.ADMIN_PASSWORD_HASH && !BCRYPT_HASH.test(env.ADMIN_PASSWORD_HASH)) {
    problems.push(
      "ADMIN_PASSWORD_HASH is not a valid bcrypt hash (expected a 60-character value starting with $2a$, $2b$ or $2y$)."
    );
  }

  if (env.PORT !== undefined && env.PORT !== "") {
    const port = Number(env.PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      problems.push("PORT must be a whole number between 1 and 65535.");
    }
  }

  if (env.TRUST_PROXY && !/^\d{1,2}$/.test(env.TRUST_PROXY)) {
    problems.push("TRUST_PROXY must be the number of proxies in front of the server (for example 1).");
  }

  for (const origin of (env.CORS_ORIGINS || "").split(",").map((o) => o.trim()).filter(Boolean)) {
    if (!/^https?:\/\/[^/\s]+\/?$/.test(origin)) {
      problems.push(`CORS_ORIGINS entry "${origin}" must be an origin like https://example.com (no path).`);
    }
  }

  // Railway erases ordinary files on every restart. Refuse to run there unless the
  // database is on attached storage, instead of losing orders without any warning.
  if (env.RAILWAY_PROJECT_ID) {
    const volume = env.RAILWAY_VOLUME_MOUNT_PATH;
    const { databasePath, uploadsDirectory } = loadConfig(env);
    const onVolume = (file) => {
      const relative = path.relative(path.resolve(volume), file);
      return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
    };
    if (!volume) {
      problems.push("No storage is attached, so orders would be lost. Add a Railway volume with mount path /data.");
    } else if (!onVolume(databasePath) || !onVolume(uploadsDirectory)) {
      problems.push(`The volume is mounted at ${volume}, but orders are saved elsewhere. Change its mount path to /data.`);
    }
  }

  return problems;
}

function envWarnings(env = process.env) {
  const warnings = [];
  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
    warnings.push("JWT_SECRET is shorter than 32 characters; use a long random value in production.");
  }
  return warnings;
}

module.exports = { isAllowedOrigin, loadConfig, validateEnv, envWarnings, REQUIRED_ENV };
