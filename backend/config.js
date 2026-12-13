const path = require("path");

const REQUIRED_ENV = ["JWT_SECRET", "ADMIN_USERNAME", "ADMIN_PASSWORD_HASH"];
const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function loadConfig(env = process.env) {
  const port = env.PORT === undefined || env.PORT === "" ? 5000 : Number(env.PORT);

  return {
    port,
    // Relative paths are resolved from the backend folder, not the shell's working directory.
    databasePath: path.resolve(__dirname, env.DATABASE_PATH || "orders.db"),
    uploadsDirectory: path.resolve(__dirname, env.UPLOADS_DIR || "uploads")
  };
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

  return problems;
}

function envWarnings(env = process.env) {
  const warnings = [];
  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
    warnings.push("JWT_SECRET is shorter than 32 characters; use a long random value in production.");
  }
  return warnings;
}

module.exports = { loadConfig, validateEnv, envWarnings, REQUIRED_ENV };
