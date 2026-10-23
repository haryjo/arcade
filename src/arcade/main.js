import { GAMES, findGame } from '../games/registry.js';
import { setupCanvas } from '../core/canvas.js';
import { idleInput } from '../core/input.js';
import { Sound } from '../core/sound.js';
import { loadSettings, saveSettings } from '../shared/settings.js';
import { getAllHighScores } from '../shared/high-scores.js';
import { GameHost, createControlItem, formatScore } from './game-host.js';
import { setDisplayText } from './display-text.js';

/** Shortcut for required DOM elements. */
function element(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node;
}

const dom = {
  menuView: element('menu-view'),
  gameView: element('game-view'),
  gameList: element('game-list'),
  previewCanvas: element('preview-canvas'),
  previewTitle: element('preview-title'),
  previewDescription: element('preview-description'),
  previewRecord: element('preview-record'),
  previewControls: element('preview-controls'),
  playButton: element('play-button'),
  backButton: element('back-button'),
  connectionStatus: element('connection-status'),
  soundToggle: element('toggle-sound'),
  crtToggle: element('toggle-crt'),
  redirectToggle: element('toggle-redirect'),
  offlineBanner: element('offline-banner'),
  offlineUrl: element('offline-url'),
  offlineMessage: element('offline-message'),
  retryButton: element('retry-button'),
};

const sound = new Sound();
const silentSound = { play() {} };

let settings = null;
let highScores = {};
let selectedIndex = 0;

const host = new GameHost({
  canvas: element('game-canvas'),
  sound,
  ui: {
    title: element('game-title'),
    score: element('score'),
    best: element('best'),
    controls: element('game-controls'),
    overlay: element('overlay'),
    overlayTitle: element('overlay-title'),
    overlayText: element('overlay-text'),
    overlayActions: element('overlay-actions'),
  },
  onExit: () => navigateTo(''),
});

/* ---------- Routing (#/ = menu, #/<game-id> = game) ---------- */

function navigateTo(gameId) {
  window.location.hash = `#/${gameId}`;
}

async function route() {
  const gameId = window.location.hash.replace(/^#\/?/, '');
  const GameClass = findGame(gameId);

  if (GameClass) {
    dom.menuView.hidden = true;
    dom.gameView.hidden = false;
    document.title = `${GameClass.meta.title} · Arcade`;
    rememberSelection(GameClass.meta.id);
    await host.load(GameClass);
    return;
  }

  host.unload();
  dom.gameView.hidden = true;
  dom.menuView.hidden = false;
  document.title = 'Arcade';
  await renderMenu();
}

/* ---------- Game selection ---------- */

async function renderMenu() {
  highScores = await getAllHighScores();
  const lastIndex = GAMES.findIndex((GameClass) => GameClass.meta.id === settings.lastGame);
  selectedIndex = Math.max(0, lastIndex);

  dom.gameList.replaceChildren(...GAMES.map((GameClass, index) => createListItem(GameClass.meta, index)));
  select(selectedIndex, { focus: true });
}

/**
 * @param {import('../core/game.js').GameMeta} meta
 * @param {number} index
 */
function createListItem(meta, index) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'game-list__item';
  button.dataset.index = String(index);

  const number = document.createElement('span');
  number.className = 'game-list__number';
  number.textContent = String(index + 1).padStart(2, '0');

  const title = document.createElement('span');
  title.className = 'game-list__title';
  setDisplayText(title, meta.title);

  const record = document.createElement('span');
  record.className = 'game-list__record';
  const best = highScores[meta.id] ?? 0;
  record.textContent = best > 0 ? formatScore(best) : '------';

  button.append(number, title, record);
  button.addEventListener('focus', () => select(index));
  button.addEventListener('mouseenter', () => select(index));
  button.addEventListener('click', () => play(index));

  item.append(button);
  return item;
}

/**
 * Highlights a game and shows its preview.
 * @param {number} index
 * @param {{ focus?: boolean }} [options]
 */
function select(index, { focus = false } = {}) {
  const count = GAMES.length;
  if (count === 0) return;

  selectedIndex = (index + count) % count;
  const buttons = dom.gameList.querySelectorAll('.game-list__item');
  buttons.forEach((button, buttonIndex) => {
    button.setAttribute('aria-current', String(buttonIndex === selectedIndex));
  });
  if (focus) buttons[selectedIndex]?.focus({ preventScroll: true });

  renderPreview(GAMES[selectedIndex]);
}

/**
 * Draws the first frame of a game in the preview screen.
 * @param {typeof import('../core/game.js').Game} GameClass
 */
function renderPreview(GameClass) {
  const { meta } = GameClass;
  setDisplayText(dom.previewTitle, meta.title);
  dom.previewDescription.textContent = meta.description;
  dom.previewRecord.textContent = formatScore(highScores[meta.id] ?? 0);
  dom.previewControls.replaceChildren(...meta.controls.map(([keys, action]) => createControlItem(keys, action)));

  const context = setupCanvas(dom.previewCanvas, meta.width, meta.height);
  const game = new GameClass({ input: idleInput, sound: silentSound });
  game.reset();
  game.render(context);
}

function play(index = selectedIndex) {
  const GameClass = GAMES[index];
  if (GameClass) navigateTo(GameClass.meta.id);
}

async function rememberSelection(gameId) {
  if (settings.lastGame === gameId) return;
  settings = await saveSettings({ lastGame: gameId });
}

/** Arrow keys, Enter and 1-9 shortcuts on the selection screen. */
function handleMenuKeys(event) {
  if (dom.menuView.hidden || event.altKey || event.ctrlKey || event.metaKey) return;

  const digit = Number.parseInt(event.key, 10);
  if (digit >= 1 && digit <= GAMES.length) {
    play(digit - 1);
    return;
  }

  switch (event.code) {
    case 'ArrowUp':
    case 'KeyW':
      event.preventDefault();
      select(selectedIndex - 1, { focus: true });
      sound.play('move');
      break;
    case 'ArrowDown':
    case 'KeyS':
      event.preventDefault();
      select(selectedIndex + 1, { focus: true });
      sound.play('move');
      break;
    case 'Enter':
    case 'Space':
      event.preventDefault();
      play();
      break;
    default:
      break;
  }
}

/* ---------- Settings ---------- */

function renderSetting(button, enabled) {
  button.setAttribute('aria-pressed', String(enabled));
  button.querySelector('.setting__value').textContent = enabled ? 'Oui' : 'Non';
}

function renderSettings() {
  sound.enabled = settings.sound;
  document.body.dataset.crt = settings.crt ? 'on' : 'off';
  renderSetting(dom.soundToggle, settings.sound);
  renderSetting(dom.crtToggle, settings.crt);
  renderSetting(dom.redirectToggle, settings.redirectWhenOffline);
}

function bindSetting(button, key) {
  button.addEventListener('click', async () => {
    settings = await saveSettings({ [key]: !settings[key] });
    renderSettings();
    button.blur();
  });
}

/* ---------- Connection status & offline banner ---------- */

/** URL of the page that failed to load, when the service worker redirected us here. */
function getFailedUrl() {
  const from = new URLSearchParams(window.location.search).get('from');
  if (!from) return null;

  try {
    const url = new URL(from);
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function setupConnection() {
  const failedUrl = getFailedUrl();

  if (failedUrl) {
    dom.offlineBanner.hidden = false;
    dom.offlineUrl.textContent = failedUrl.hostname;
    dom.retryButton.addEventListener('click', () => {
      window.location.href = failedUrl.href;
    });
  }

  const renderStatus = () => {
    const online = navigator.onLine;
    dom.connectionStatus.textContent = online ? 'En ligne' : 'Hors ligne';
    dom.connectionStatus.dataset.online = String(online);

    if (failedUrl) {
      dom.offlineMessage.textContent = online
        ? 'Connexion rétablie. Tu peux recharger la page :'
        : 'Pas de connexion. La page t’attendra :';
      dom.retryButton.classList.toggle('button--primary', online);
    }
  };

  window.addEventListener('online', renderStatus);
  window.addEventListener('offline', renderStatus);
  renderStatus();
}

/* ---------- Boot ---------- */

async function init() {
  settings = await loadSettings();
  renderSettings();
  bindSetting(dom.soundToggle, 'sound');
  bindSetting(dom.crtToggle, 'crt');
  bindSetting(dom.redirectToggle, 'redirectWhenOffline');

  dom.playButton.addEventListener('click', () => play());
  dom.backButton.addEventListener('click', () => navigateTo(''));
  document.addEventListener('keydown', handleMenuKeys);
  window.addEventListener('hashchange', route);
  setupConnection();

  // Canvas text only uses a web font once it is loaded.
  await Promise.allSettled([document.fonts.load('16px "VT323"'), document.fonts.load('16px "Press Start 2P"')]);
  await route();
}

init().catch((error) => {
  console.error('[arcade] Failed to start', error);
});
