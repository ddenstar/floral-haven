// Prints fresh settings for a TEST site, ready to paste into the host's
// variables screen. Nothing is saved or sent anywhere.
// Run from the backend folder: node make-settings.js
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");

const password = crypto.randomBytes(15).toString("base64url");

console.log(`
1) Paste these lines into the host's variables screen:

JWT_SECRET=${crypto.randomBytes(48).toString("hex")}
ADMIN_USERNAME=test-admin
ADMIN_PASSWORD_HASH=${bcrypt.hashSync(password, 12)}
RAILWAY_DEPLOYMENT_DRAINING_SECONDS=10

2) Save this login in your password manager. It is shown only once:

Username: test-admin
Password: ${password}

Do not put either part in GitHub, email or chat. Lost it? Run this again and replace the settings.
`);
