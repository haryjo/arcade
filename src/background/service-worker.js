import { loadSettings } from '../shared/settings.js';

const ARCADE_PAGE = 'src/arcade/arcade.html';

/** Errors for which Chrome shows its "No internet" page (the one with the dino). */
const OFFLINE_ERRORS = new Set(['net::ERR_INTERNET_DISCONNECTED']);

const arcadeUrl = () => chrome.runtime.getURL(ARCADE_PAGE);

/**
 * Focuses the arcade if a tab already shows it, otherwise opens a new tab.
 */
async function openArcade() {
  const [existingTab] = await chrome.tabs.query({ url: `${arcadeUrl()}*` });

  if (existingTab?.id !== undefined) {
    await chrome.tabs.update(existingTab.id, { active: true });
    await chrome.windows.update(existingTab.windowId, { focused: true });
    return;
  }

  await chrome.tabs.create({ url: arcadeUrl() });
}

/**
 * Replaces Chrome's offline error page with the arcade, keeping the failed
 * URL so the player can reload it once the connection is back.
 * @param {chrome.webNavigation.WebNavigationFramedErrorCallbackDetails} details
 */
async function handleNavigationError(details) {
  const isMainFrame = details.frameId === 0;
  if (!isMainFrame || !OFFLINE_ERRORS.has(details.error)) return;

  const { redirectWhenOffline } = await loadSettings();
  if (!redirectWhenOffline) return;

  const target = new URL(arcadeUrl());
  target.searchParams.set('from', details.url);

  try {
    await chrome.tabs.update(details.tabId, { url: target.href });
  } catch (error) {
    // The tab may have been closed in the meantime.
    console.warn('[arcade] Could not redirect tab', error);
  }
}

chrome.webNavigation.onErrorOccurred.addListener(handleNavigationError, {
  url: [{ schemes: ['http', 'https'] }],
});

chrome.action.onClicked.addListener(() => {
  openArcade();
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-arcade') openArcade();
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) openArcade();
});
