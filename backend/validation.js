// Small, dependency-free input validators shared by the API routes.

const LIMITS = {
  name: 100,
  email: 254,
  phone: 30,
  address: 300,
  message: 500,
  contact: 200,
  location: 200,
  budget: 100,
  notes: 2000,
  productName: 120,
  tag: 60,
  category: 60,
  description: 2000,
  password: 200
};

// Trimmed string within a length limit. Returns null if missing/invalid.
function cleanText(value, max, { required = true } = {}) {
  if (value === undefined || value === null) return required ? null : "";
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  if (required && !text) return null;
  if (text.length > max) return null;
  return text;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function isEmail(value) {
  return typeof value === "string" && value.length <= LIMITS.email && EMAIL.test(value.trim());
}

// Digits plus common separators; at least 7 digits.
function isPhone(value) {
  if (typeof value !== "string") return false;
  const text = value.trim();
  if (!text || text.length > LIMITS.phone || !/^[0-9+().\-\s]+$/.test(text)) return false;
  return (text.match(/\d/g) || []).length >= 7;
}

// Calendar date "YYYY-MM-DD" that actually exists.
function parseDate(value) {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return null;
  return text;
}

// Today or later (with one day of slack for customers in time zones behind UTC),
// and no more than maxDaysAhead in the future.
function isUpcomingDate(text, { now = new Date(), maxDaysAhead = 730 } = {}) {
  const day = 24 * 60 * 60 * 1000;
  const date = Date.parse(`${text}T00:00:00Z`);
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return date >= todayUtc - day && date <= todayUtc + maxDaysAhead * day;
}

function isPrice(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 100000 &&
    Math.abs(Math.round(value * 100) - value * 100) < 1e-6;
}

function isStock(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 100000;
}

// active flag: accept 0/1 and booleans, return 0/1 or null.
function toActiveFlag(value) {
  if (value === 1 || value === true) return 1;
  if (value === 0 || value === false) return 0;
  return null;
}

// Catalog keys ("pinkVase", "selected-roses.jpg") or files we stored in /uploads.
// Anything else (external URLs, javascript:, paths) is rejected.
const CATALOG_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const UPLOAD_PATH = /^\/uploads\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
function isSafeImageKey(value) {
  return typeof value === "string" && (CATALOG_KEY.test(value) || UPLOAD_PATH.test(value));
}

module.exports = {
  LIMITS,
  cleanText,
  isEmail,
  isPhone,
  parseDate,
  isUpcomingDate,
  isPrice,
  isStock,
  toActiveFlag,
  isSafeImageKey
};
