import { setupCanvas } from '../core/canvas.js';
import { GameLoop } from '../core/game-loop.js';
import { Input } from '../core/input.js';
import { getHighScore, submitScore } from '../shared/high-scores.js';

/** Lifecycle of a game session. */
const State = Object.freeze({
  READY: 'ready',
  PLAYING: 'playing',
  PAUSED: 'paused',
  OVER: 'over',
});

const START_KEYS = ['Space', 'Enter'];
const PAUSE_KEYS = ['KeyP'];
const EXIT_KEYS = ['Escape'];

/**
 * Runs one game at a time inside the arcade page.
 *
 * It owns everything games share: canvas setup, the loop, the
 * ready / pause / game-over screens, scores and high scores.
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
  #displayedScore = -1;
  #loadToken = 0;

  /**
   * @param {object} options
   * @param {HTMLCanvasElement} options.canvas
   * @param {{ title: HTMLElement, score: HTMLElement, best: HTMLElement, controls: HTMLElement, overlay: HTMLElement, overlayTitle: HTMLElement, overlayText: HTMLElement }} options.ui
   * @param {import('../core/sound.js').Sound} options.sound
   * @param {() => void} options.onExit Called when the player leaves the game (Escape).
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

    ui.overlay.addEventListener('click', () => this.#primaryAction());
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

    this.#ui.title.textContent = meta.title;
    this.#renderControls(meta.controls);
    this.#displayedScore = -1;
    this.#ui.best.textContent = '0';

    // A focused button would otherwise react to Space while playing.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    this.#input.attach();
    this.#setState(State.READY);
    this.#loop.start();

    const best = await getHighScore(meta.id);
    if (token === this.#loadToken) {
      this.#ui.best.textContent = best.toLocaleString('fr-FR');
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

  #update(dt) {
    const input = this.#input;
    const game = this.#game;
    if (!input || !game) return;

    if (input.wasPressed(...EXIT_KEYS)) {
      input.endFrame();
      this.#onExit();
      return;
    }

    switch (this.#state) {
      case State.READY:
      case State.OVER:
        if (input.wasPressed(...START_KEYS)) this.#primaryAction();
        break;
      case State.PAUSED:
        if (input.wasPressed(...PAUSE_KEYS, ...START_KEYS)) this.#setState(State.PLAYING);
        break;
      case State.PLAYING:
        if (input.wasPressed(...PAUSE_KEYS)) {
          this.#setState(State.PAUSED);
          break;
        }
        game.update(dt);
        if (game.isOver) this.#finish();
        break;
      default:
        break;
    }

    input.endFrame();
  }

  #render() {
    if (!this.#game || !this.#context) return;

    this.#context.save();
    this.#game.render(this.#context);
    this.#context.restore();

    if (this.#game.score !== this.#displayedScore) {
      this.#displayedScore = this.#game.score;
      this.#ui.score.textContent = this.#game.score.toLocaleString('fr-FR');
    }
  }

  /** Space, Enter or a click on the overlay: start, resume or restart. */
  #primaryAction() {
    if (!this.#game || !this.#input) return;

    if (this.#state === State.OVER) {
      this.#game.reset();
    }
    if (this.#state !== State.PLAYING) {
      // The click or key that started the game must not be seen by the game itself.
      this.#input.consumeClicks();
      this.#input.endFrame();
      this.#setState(State.PLAYING);
    }
  }

  async #finish() {
    const game = this.#game;
    const { id } = game.constructor.meta;
    const finalScore = game.score;

    this.#setState(State.OVER);

    const { best, isRecord } = await submitScore(id, finalScore);
    if (game !== this.#game) return;

    this.#ui.best.textContent = best.toLocaleString('fr-FR');
    if (isRecord && finalScore > 0) {
      this.#ui.overlayText.textContent = `Nouveau record : ${finalScore.toLocaleString('fr-FR')} ! Espace pour rejouer`;
    }
  }

  #setState(state) {
    this.#state = state;
    const { overlay, overlayTitle, overlayText } = this.#ui;
    const game = this.#game;
    const meta = game?.constructor.meta;

    const screens = {
      [State.READY]: [meta?.title ?? '', 'Espace ou clic pour jouer'],
      [State.PAUSED]: ['Pause', 'P ou Espace pour reprendre'],
      [State.OVER]: [
        game?.overMessage ?? 'Partie terminée',
        `Score : ${(game?.score ?? 0).toLocaleString('fr-FR')} · Espace pour rejouer`,
      ],
    };

    const screen = screens[state];
    overlay.hidden = !screen;
    overlay.dataset.state = state;
    if (screen) {
      [overlayTitle.textContent, overlayText.textContent] = screen;
    }
  }

  /** @param {Array<[string, string]>} controls */
  #renderControls(controls) {
    const items = [...controls, ['P', 'Pause'], ['Échap', 'Retour au menu']];
    this.#ui.controls.replaceChildren(
      ...items.map(([keys, action]) => {
        const item = document.createElement('li');
        const key = document.createElement('kbd');
        key.textContent = keys;
        item.append(key, ` ${action}`);
        return item;
      }),
    );
  }
}
