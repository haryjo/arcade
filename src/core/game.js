/**
 * @typedef {object} GameMeta
 * @property {string} id Unique id, also used in the URL (#/id) and for high scores.
 * @property {string} title Display name.
 * @property {string} description One-line pitch shown in the menu.
 * @property {string} icon Emoji shown on the menu card.
 * @property {number} width Logical canvas width.
 * @property {number} height Logical canvas height.
 * @property {Array<[string, string]>} controls Pairs of [keys, action] shown under the game.
 */

/**
 * Base class for every arcade game.
 *
 * The arcade shell (GameHost) owns the canvas, the loop, pausing and the
 * game-over screen. A game only has to:
 * - describe itself in `static meta`;
 * - (re)initialise its state in `reset()`;
 * - advance its simulation in `update(dt)` using `this.input`;
 * - draw itself in `render(ctx)`;
 * - call `this.end()` when the game is lost (or won).
 */
export class Game {
  /** @type {GameMeta} */
  static meta = {
    id: 'game',
    title: 'Game',
    description: '',
    icon: '🎮',
    width: 480,
    height: 480,
    controls: [],
  };

  /**
   * @param {{ input: import('./input.js').Input, sound: import('./sound.js').Sound }} services
   */
  constructor({ input, sound }) {
    this.input = input;
    this.sound = sound;
    this.score = 0;
    this.isOver = false;
    /** @type {string | null} Message shown on the game-over screen. */
    this.overMessage = null;
  }

  get width() {
    return this.constructor.meta.width;
  }

  get height() {
    return this.constructor.meta.height;
  }

  /** Puts the game back in its initial state. Subclasses must call `super.reset()`. */
  reset() {
    this.score = 0;
    this.isOver = false;
    this.overMessage = null;
  }

  /**
   * Advances the simulation by `dt` seconds.
   * @param {number} dt
   */
  update(dt) {}

  /**
   * Draws the current frame.
   * @param {CanvasRenderingContext2D} ctx
   */
  render(ctx) {}

  /**
   * Ends the game.
   * @param {string | null} [message]
   */
  end(message = null) {
    this.isOver = true;
    this.overMessage = message;
  }
}
