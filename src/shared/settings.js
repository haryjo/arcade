import { read, write } from './storage.js';

const SETTINGS_KEY = 'settings';

/** User preferences, shared by the arcade page and the service worker. */
export const DEFAULT_SETTINGS = Object.freeze({
  /** Play sound effects. */
  sound: true,
  /** Replace Chrome's "No internet" page with the arcade. */
  redirectWhenOffline: true,
  /** Scanlines over the game screen. */
  crt: true,
  /** Id of the game selected last in the menu. */
  lastGame: null,
});

/**
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function loadSettings() {
  const stored = await read(SETTINGS_KEY, {});
  return { ...DEFAULT_SETTINGS, ...stored };
}

/**
 * Merges `patch` into the stored settings.
 * @param {Partial<typeof DEFAULT_SETTINGS>} patch
 * @returns {Promise<typeof DEFAULT_SETTINGS>} The updated settings.
 */
export async function saveSettings(patch) {
  const next = { ...(await loadSettings()), ...patch };
  await write(SETTINGS_KEY, next);
  return next;
}
