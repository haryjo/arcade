import { GAMES, findGame } from '../games/registry.js';
import { Sound } from '../core/sound.js';
import { loadSettings, saveSettings } from '../shared/settings.js';
import { getAllHighScores } from '../shared/high-scores.js';
import { GameHost } from './game-host.js';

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
  backButton: element('back-button'),
  connectionStatus: element('connection-status'),
  soundToggle: element('toggle-sound'),
  redirectToggle: element('toggle-redirect'),
  offlineBanner: element('offline-banner'),
  offlineUrl: element('offline-url'),
  offlineMessage: element('offline-message'),
  retryButton: element('retry-button'),
};

const sound = new Sound();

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
    await host.load(GameClass);
    return;
  }

  host.unload();
  dom.gameView.hidden = true;
  dom.menuView.hidden = false;
  document.title = 'Arcade';
  await renderMenu();
}

/* ---------- Menu ---------- */

async function renderMenu() {
  const highScores = await getAllHighScores();

  if (GAMES.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'game-grid__empty';
    empty.textContent = 'Aucun jeu pour le moment.';
    dom.gameList.replaceChildren(empty);
    return;
  }

  dom.gameList.replaceChildren(...GAMES.map((GameClass) => createGameCard(GameClass.meta, highScores[GameClass.meta.id] ?? 0)));
}

/**
 * @param {import('../core/game.js').GameMeta} meta
 * @param {number} best
 */
function createGameCard(meta, best) {
  const item = document.createElement('li');
  const link = document.createElement('a');
  link.className = 'game-card';
  link.href = `#/${meta.id}`;

  const icon = document.createElement('span');
  icon.className = 'game-card__icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = meta.icon;

  const title = document.createElement('span');
  title.className = 'game-card__title';
  title.textContent = meta.title;

  const description = document.createElement('span');
  description.className = 'game-card__description';
  description.textContent = meta.description;

  const record = document.createElement('span');
  record.className = 'game-card__record';
  record.textContent = best > 0 ? `Record : ${best.toLocaleString('fr-FR')}` : 'Pas encore joué';

  link.append(icon, title, description, record);
  item.append(link);
  return item;
}

/* ---------- Settings ---------- */

function renderToggle(button, enabled, labels) {
  button.setAttribute('aria-pressed', String(enabled));
  button.title = enabled ? labels.on : labels.off;
  button.querySelector('.toggle__label').textContent = enabled ? labels.on : labels.off;
}

const SOUND_LABELS = { on: 'Son activé', off: 'Son coupé' };
const REDIRECT_LABELS = { on: 'Arcade auto hors ligne', off: 'Arcade auto désactivée' };

async function setupSettings() {
  let settings = await loadSettings();
  sound.enabled = settings.sound;
  renderToggle(dom.soundToggle, settings.sound, SOUND_LABELS);
  renderToggle(dom.redirectToggle, settings.redirectWhenOffline, REDIRECT_LABELS);

  dom.soundToggle.addEventListener('click', async () => {
    settings = await saveSettings({ sound: !settings.sound });
    sound.enabled = settings.sound;
    renderToggle(dom.soundToggle, settings.sound, SOUND_LABELS);
  });

  dom.redirectToggle.addEventListener('click', async () => {
    settings = await saveSettings({ redirectWhenOffline: !settings.redirectWhenOffline });
    renderToggle(dom.redirectToggle, settings.redirectWhenOffline, REDIRECT_LABELS);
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
        ? 'La connexion est revenue. Tu peux recharger la page quand tu veux.'
        : 'Pas de connexion pour l’instant. En attendant, fais une partie !';
      dom.retryButton.classList.toggle('button--highlight', online);
    }
  };

  window.addEventListener('online', renderStatus);
  window.addEventListener('offline', renderStatus);
  renderStatus();
}

/* ---------- Boot ---------- */

async function init() {
  dom.backButton.addEventListener('click', () => navigateTo(''));
  window.addEventListener('hashchange', route);

  setupConnection();
  await setupSettings();
  await route();
}

init().catch((error) => {
  console.error('[arcade] Failed to start', error);
});
