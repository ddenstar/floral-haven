// Single place that decides where the backend lives and how product images resolve.
//
// - VITE_API_URL set (e.g. "https://api.example.com"): requests go straight to that origin.
// - VITE_API_URL not set: requests use the site's base path ("/floral-haven/api/..."),
//   which the Vite dev/preview server proxies to the backend on port 5000. This also
//   works from other devices on the LAN (an iPad), where "localhost" would be the iPad.

function trimTrailingSlashes(value) {
  return String(value || "").replace(/\/+$/, "");
}

export function getBackendBase(env = import.meta.env) {
  const configured = trimTrailingSlashes(env?.VITE_API_URL);
  if (configured) return configured;
  return trimTrailingSlashes(env?.BASE_URL || "/");
}

export const BACKEND_BASE = getBackendBase();

// apiUrl("/api/products") -> "/floral-haven/api/products" or "https://api.example.com/api/products"
export function apiUrl(path, base = BACKEND_BASE) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Turns a stored image key into something an <img> can load.
// Accepts catalog keys ("pinkVase"), uploaded files stored as "/uploads/<file>",
// legacy upload URLs saved as "http://localhost:5000/uploads/<file>", and full https URLs.
export function resolveProductImage(key, images, base = BACKEND_BASE) {
  if (typeof key !== "string" || !key.trim()) return undefined;
  const value = key.trim();

  if (Object.prototype.hasOwnProperty.call(images, value)) return images[value];

  const uploadPath = (pathname) => `${base}${pathname}`;

  if (value.startsWith("/uploads/")) return uploadPath(value);
  if (value.startsWith("uploads/")) return uploadPath(`/${value}`);
  // Older dev builds sometimes stored the proxied path.
  if (value.startsWith("/floral-haven/uploads/")) return uploadPath(value.slice("/floral-haven".length));

  try {
    const url = new URL(value);
    if (LOCAL_HOSTS.includes(url.hostname) && url.pathname.startsWith("/uploads/")) {
      return uploadPath(`${url.pathname}${url.search}`);
    }
    if (url.protocol === "https:" || url.protocol === "http:") return value;
  } catch {
    /* Unknown image key. */
  }

  return undefined;
}

// crypto.randomUUID only exists in secure contexts (HTTPS or localhost).
// getRandomValues also works over plain HTTP, e.g. testing on an iPad over the LAN.
export function createCheckoutId(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("This browser cannot create a checkout ID.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
