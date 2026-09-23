// getRandomValues is available during local HTTP testing, unlike randomUUID.
export function createCheckoutId(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== 'function') {
    throw new Error('This browser cannot create a checkout ID.');
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function resolveProductImage(key, images) {
  if (typeof key !== 'string') return undefined;
  if (Object.prototype.hasOwnProperty.call(images, key)) return images[key];
  if (key.startsWith('/floral-haven/uploads/')) return key;
  if (key.startsWith('/uploads/')) return `/floral-haven${key}`;
  if (key.startsWith('uploads/')) return `/floral-haven/${key}`;
  try {
    const url = new URL(key);
    if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && url.pathname.startsWith('/uploads/')) {
      return `/floral-haven${url.pathname}${url.search}`;
    }
    if (url.protocol === 'https:' || url.protocol === 'http:') return key;
  } catch { /* Unknown image key. */ }
  return undefined;
}
