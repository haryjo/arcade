import { setupCanvas } from '../core/canvas.js';
import { GameLoop } from '../core/game-loop.js';
import { Input } from '../core/input.js';
import { getHighScore, submitScore } from '../shared/high-scores.js';
import { setDisplayText } from './display-text.js';

/** Lifecycle of a game session. */
const State = Object.freeze({
  READY: 'ready',
  PLAYING: 'playing',
  PAUSED: 'paused',
  OVER: 'over',
});

const KEYS = {
  confirm: ['Space', 'Enter'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  exit: ['Escape'],
};

const SCORE_DIGITS = 6;

/** Arcade-style zero padded score: 000120. */
export function formatScore(score) {
  return String(Math.max(0, Math.floor(score))).padStart(SCORE_DIGITS, '0');
}

/**
 * Runs one game at a time inside the arcade page.
 *
 * It owns everything games share: canvas setup, the loop, the
 * ready / pause / game-over screens, scores and high scores.
 *
 * Keys: Space/Enter start or resume, P/Escape pause, R restart,
 * Escape on a paused or finished game goes back to the menu.
 */
export class GameHost {
  #canvas;
  #ui;
  #sound;
  #onExit;
  #loop;
  #context = null;
  #input = null;
  /** @type {import('../core/game.js').Game | null} */
  #game = null;
  #state = State.READY;
  /** Record saved in storage. */
  #savedBest = 0;
  /** Record currently displayed (follows the score once beaten). */
  #best = 0;
  #displayedScore = -1;
  #loadToken = 0;

  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {{ title: HTMLElement, score: HTMLElement, best: HTMLElement, controls: HTMLElement, overlay: HTMLElement, overlayTitle: HTMLElement, overlayText: HTMLElement, overlayActions: HTMLElement }} options.ui
   * @param {import('../core/sound.js').Sound} options.sound
   * @param {() => void} options.onExit Called when the player goes back to the menu.
   */
  constructor({ canvas, ui, sound, onExit }) {
    this.#canvas = canvas;
    this.#ui = ui;
    this.#sound = sound;
    this.#onExit = onExit;
    this.#loop = new GameLoop({
      update: (dt) => this.#update(dt),
      render: () => this.#render(),
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause();
    });
    window.addEventListener('blur', () => this.pause());
  }

  /**
   * Loads and displays a game, ready to start.
   * @param {typeof import('../core/game.js').Game} GameClass
   */
  async load(GameClass) {
    this.unload();
    const token = ++this.#loadToken;
    const { meta } = GameClass;

    this.#context = setupCanvas(this.#canvas, meta.width, meta.height);
    this.#input = new Input(this.#canvas, meta);
    this.#game = new GameClass({ input: this.#input, sound: this.#sound });
    this.#game.reset();

    setDisplayText(this.#ui.title, meta.title);
    this.#renderControls(meta.controls);
    this.#savedBest = 0;
    this.#setBest(0);
    this.#displayedScore = -1;

    // A focused button would otherwise react to Space or Enter while playing.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    this.#input.attach();
    this.#setState(State.READY);
    this.#loop.start();

    const best = await getHighScore(meta.id);
    if (token === this.#loadToken) {
      this.#savedBest = best;
      this.#setBest(best);
    }
  }

  /** Stops the current game and releases its listeners. */
  unload() {
    this.#loadToken += 1;
    this.#loop.stop();
    this.#input?.detach();
    this.#input = null;
    this.#game = null;
  }

  pause() {
    if (this.#state === State.PLAYING) this.#setState(State.PAUSED);
  }

  /* ---------- Loop ---------- */

  #update(dt) {
    const input = this.#input;
    const game = this.#game;
    if (!input || !game) return;

    switch (this.#state) {
      case State.PLAYING:
        if (input.wasPressed(...KEYS.pause)) {
          this.#setState(State.PAUSED);
        } else {
          game.update(dt);
          if (game.isOver) this.#finish();
        }
        break;
      case State.PAUSED:
        if (input.wasPressed(...KEYS.exit)) this.#exit();
        else if (input.wasPressed(...KEYS.restart)) this.#restart();
        else if (input.wasPressed(...KEYS.confirm, 'KeyP')) this.#start();
        break;
      case State.OVER:
        if (input.wasPressed(...KEYS.exit)) this.#exit();
        else if (input.wasPressed(...KEYS.confirm, ...KEYS.restart)) this.#restart();
        break;
      default:
        if (input.wasPressed(...KEYS.exit)) this.#exit();
        else if (input.wasPressed(...KEYS.confirm)) this.#start();
        break;
    }

    // The input may have been released by #exit().
    this.#input?.endFrame();
  }

  #render() {
    const game = this.#game;
    if (!game || !this.#context) return;

    this.#context.save();
    game.render(this.#context);
    this.#context.restore();

    if (game.score !== this.#displayedScore) {
      this.#displayedScore = game.score;
      this.#ui.score.textContent = formatScore(game.score);
      // The record follows the score live once it is beaten.
      if (game.score > this.#best) this.#setBest(game.score, true);
    }
  }

  /* ---------- Actions ---------- */

  #start() {
    if (!this.#input) return;
    // The click or key that started the game must not be seen by the game itself.
    this.#input.consumeClicks();
    this.#input.endFrame();
    this.#setState(State.PLAYING);
  }

  #restart() {
    if (!this.#game) return;
    this.#game.reset();
    // An abandoned game must not keep its unsaved score as the record.
    this.#setBest(this.#savedBest);
    this.#start();
  }

  #exit() {
    this.#onExit();
  }

  async #finish() {
    const game = this.#game;
    const { id } = game.constructor.meta;
    const finalScore = game.score;

    this.#setState(State.OVER);

    const { best, isRecord } = await submitScore(id, finalScore);
    if (game !== this.#game) return;

    this.#savedBest = best;
    if (!isRecord || finalScore === 0) return;

    this.#ui.overlay.dataset.record = 'true';
    this.#ui.overlayText.textContent = `Nouveau record : ${formatScore(finalScore)}`;
  }

  /* ---------- UI ---------- */

  #setBest(value, beaten = false) {
    this.#best = value;
    this.#ui.best.textContent = formatScore(value);
    this.#ui.best.classList.toggle('is-beaten', beaten);
  }

  #setState(state) {
    this.#state = state;
    const { overlay, overlayTitle, overlayText } = this.#ui;
    const game = this.#game;
    const meta = game?.constructor.meta;

    const screens = {
      [State.READY]: {
        title: meta?.title ?? '',
        text: meta?.description ?? '',
        actions: [['Jouer', 'Espace', () => this.#start()]],
      },
      [State.PAUSED]: {
        title: 'Pause',
        text: '',
        actions: [
          ['Reprendre', 'Espace', () => this.#start()],
          ['Recommencer', 'R', () => this.#restart()],
          ['Menu', 'Échap', () => this.#exit()],
        ],
      },
      [State.OVER]: {
        title: game?.overMessage ?? 'Partie terminée',
        text: `Score : ${formatScore(game?.score ?? 0)}`,
        actions: [
          ['Rejouer', 'Espace', () => this.#restart()],
          ['Menu', 'Échap', () => this.#exit()],
        ],
      },
    };

    const screen = screens[state];
    overlay.hidden = !screen;
    overlay.dataset.state = state;
    delete overlay.dataset.record;
    if (!screen) return;

    setDisplayText(overlayTitle, screen.title);
    overlayText.textContent = screen.text;
    overlayText.hidden = !screen.text;
    this.#renderActions(screen.actions);
  }

  /** @param {Array<[string, string, () => void]>} actions [label, key hint, handler] */
  #renderActions(actions) {
    this.#ui.overlayActions.replaceChildren(
      ...actions.map(([label, key, handler], index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = index === 0 ? 'button button--primary' : 'button';

        const text = document.createElement('span');
        setDisplayText(text, label);
        const hint = document.createElement('kbd');
        hint.textContent = key;
        button.append(text, hint);

        button.addEventListener('click', () => {
          button.blur();
          handler();
        });
        return button;
      }),
    );
  }

  /** @param {Array<[string, string]>} controls */
  #renderControls(controls) {
    const items = [...controls, ['P / Échap', 'Pause'], ['R', 'Recommencer (en pause)']];
    this.#ui.controls.replaceChildren(...items.map(([keys, action]) => createControlItem(keys, action)));
  }
}

/**
 * Builds "<kbd>keys</kbd> action".
 * @param {string} keys
 * @param {string} action
 */
export function createControlItem(keys, action) {
  const item = document.createElement('li');
  const key = document.createElement('kbd');
  key.textContent = keys;
  const label = document.createElement('span');
  label.textContent = action;
  item.append(key, label);
  return item;
}
