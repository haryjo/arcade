/**
 * Promise-based key/value storage.
 *
 * Uses `chrome.storage.local` inside the extension (shared between the arcade
 * page and the service worker) and falls back to `localStorage` so the arcade
 * can also be opened as a plain web page during development.
 */

const chromeArea = globalThis.chrome?.storage?.local;

/**
 * Reads a value from storage.
 * @template T
 * @param {string} key
 * @param {T} fallback Value returned when nothing is stored yet.
 * @returns {Promise<T>}
 */
export async function read(key, fallback) {
  if (chromeArea) {
    const result = await chromeArea.get(key);
    return result[key] ?? fallback;
  }

  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/**
 * Writes a JSON-serializable value to storage.
 * @param {string} key
 * @param {unknown} value
 * @returns {Promise<void>}
 */
export async function write(key, value) {
  if (chromeArea) {
    await chromeArea.set({ [key]: value });
    return;
  }

  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable (private mode, quota exceeded): fail silently.
  }
}
